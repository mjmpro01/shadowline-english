# Deploying to production

The first production host is an Oracle Cloud Ampere VM (ARM64, 4 cores, 24 GB,
Ubuntu 24.04) that already runs other sites behind its own nginx. This is the
runbook for that shape of machine: one host, Docker Compose, the host's nginx
in front, Jenkins deploying `main`.

Everything Shadowline-specific runs from `server/docker-compose.yml` plus
`server/docker-compose.prod.yml`, which `.env` turns on. What the second file
changes is listed at its top: nothing published beyond 127.0.0.1, the API on
8090, audio on a volume served from the app's own origin instead of MinIO,
Keycloak in production mode, no Mailhog, and restarts with the host.

## 1. Before the server

| What | Where | Notes |
|---|---|---|
| DNS | your registrar | `A` records for the bare domain, `www.`, `app.` and `auth.` (and `ci.` for Jenkins) → the VM's public IP |
| Ports 80/443 | Oracle Console → VCN → Security List (or NSG) | Ingress TCP 80 and 443 from 0.0.0.0/0. The host's own iptables already allows them |
| Google sign-in | console.cloud.google.com → Google Auth Platform | A Web client with redirect `https://app.<domain>/auth/google/callback`; Audience → **Publish app**, or only listed test users get in. Branding: home page `https://<domain>/`, privacy `https://app.<domain>/privacy`, terms `https://app.<domain>/terms`, authorized domain `<domain>` — and the domain verified in Search Console (see *The landing page*) |
| Mail | Brevo, Mailgun, SES, … | SMTP host, port 587, user, password, and a verified sender address |
| Tutor | 9router dashboard | A key of Shadowline's own, so it can be revoked alone. Retire any key that has been pasted anywhere |
| Disk | Oracle Console → Boot volume → Edit | 100 GB is plenty to start; growing it is online (`growpart` + `resize2fs`) |
| Backups | Oracle Console → Storage → Buckets; your user → Customer secret keys | A private bucket for nightly backups (section 5). Always Free covers 20 GB |
| Image registry | Oracle Console → Developer Services → Container Registry | Note the **region key** (e.g. `sin`) and the tenancy **namespace** (shown on the registry page). Create an **Auth Token** under your user → Auth tokens: it is the registry password. Set a retention policy (keep the last ~10 tags) so old images do not pile up |

Docker Compose has to be 2.24 or later (`docker compose version`) for the
`!reset` and `!override` tags in the prod file.

## 2. The server

The repository is private, so the server needs read access to it: a deploy
key (`ssh-keygen -t ed25519`, the public half under GitHub → Settings →
Deploy keys, read-only) or an HTTPS token.

```bash
sudo mkdir -p /opt/shadowline && sudo chown "$USER:$USER" /opt/shadowline
git clone git@github.com:mjmpro01/shadowline-english.git /opt/shadowline
cd /opt/shadowline/server
cp .env.example .env
```

### `.env`

Start from `.env.example` and change at least these. Every secret is new —
the API refuses to start over https with any value this repository ships.

```bash
COMPOSE_FILE=docker-compose.yml:docker-compose.prod.yml

# Oracle Container Registry: <region-key>.ocir.io/<namespace>/<prefix>, written
# out in full — compose does not see shell variables like $NS here, and an
# empty one leaves ".ocir.io//shadowline", an invalid image name.
# Shadowline's three images are $REGISTRY/api, /workers and /web. IMAGE_TAG is
# written by Jenkins on every deploy; leave it out at first.
REGISTRY=sin.ocir.io/<namespace>/shadowline

POSTGRES_PASSWORD=<openssl rand -hex 24>
DATABASE_URL=postgres://shadowline:<same>@postgres:5432/shadowline?sslmode=disable
SESSION_SECRET=<openssl rand -base64 32>

APP_ORIGIN=https://app.<domain>
OAUTH_REDIRECT_URL=https://app.<domain>/auth/google/callback
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
ADMIN_EMAILS=you@<domain>

KEYCLOAK_PUBLIC_URL=https://auth.<domain>
KEYCLOAK_REDIRECT_URL=https://app.<domain>/auth/keycloak/callback
KEYCLOAK_CLIENT_SECRET=<openssl rand -hex 24>
KEYCLOAK_ADMIN_PASSWORD=<openssl rand -hex 16>
REQUIRE_VERIFIED_EMAIL=1

SMTP_HOST=...
SMTP_PORT=587
SMTP_FROM=noreply@<domain>
SMTP_USER=...
SMTP_PASSWORD=...

# Audio lives on the volume (the prod file sets DISK_ROOT); leave S3 unset.
# The two keys are still read (MinIO's service is defined, if not started),
# and the secret is checked like the others.
S3_ENDPOINT=
S3_ACCESS_KEY=shadowline
S3_SECRET_KEY=<anything random — not change-me>

TUTOR_API_URL=http://host.docker.internal:20128/v1
TUTOR_API_KEY=...
TUTOR_MODEL=cc/claude-haiku-4-5-20251001   # a model id or combo from 9router's list
TUTOR_DAILY_TOTAL=2000

# The tutor's natural voice (optional). Blank = the browser's own voice.
TUTOR_VOICE_API_KEY=...                         # an OpenAI API key, only here
# TUTOR_VOICE_NAME=coral                        # or nova, shimmer, sage…
# TUTOR_VOICE_DAILY_CHARS_PER_LEARNER=30000
# TUTOR_VOICE_DAILY_CHARS_TOTAL=1000000         # the voice's daily ceiling
```

`VITE_API_URL` stays empty: the app and the API share `app.<domain>`.

The Keycloak values (client secret, redirect URLs, SMTP) are read once, when
the realm is first imported from `server/keycloak-prod/`. Changing them later
means changing them in Keycloak's admin console as well as here.

### The tutor, when 9router runs on the host

9router on `127.0.0.1:20128` cannot be reached from a container:
`host.docker.internal` is the Docker bridge's address, not the host's loopback.
Make 9router listen on all addresses (for a Next.js server, `HOSTNAME=0.0.0.0`
in its environment), then let Docker's networks — and only them — through:

```bash
sudo iptables -I INPUT 5 -s 172.16.0.0/12 -p tcp --dport 20128 -j ACCEPT
sudo netfilter-persistent save
```

The VCN does not open 20128, and the host's final `REJECT` stops everyone else.
Check from inside: `docker compose exec api wget -qO- http://host.docker.internal:20128/v1/models`.

### nginx and certificates

The `listen 443 ssl` blocks in `ops/nginx/vhost.example.conf` need a
certificate before nginx will load them, so the certificate comes first, from
the port-80 blocks alone:

1. Copy only the two `listen 80` server blocks for `app.` and `auth.` (they
   answer the ACME challenge from `/var/www/html` and redirect the rest) into
   `/etc/nginx/sites-available/shadowline`, with the real names; link it into
   `sites-enabled`; `sudo nginx -t && sudo systemctl reload nginx`.
2. `sudo certbot certonly --webroot -w /var/www/html -d app.<domain> -d auth.<domain>`
3. Add the two `listen 443 ssl` blocks, with their `ssl_certificate` lines
   uncommented and pointing at `/etc/letsencrypt/live/app.<domain>/` (one
   certificate covers both names); `sudo nginx -t && sudo systemctl reload nginx`.

Nothing in these blocks is a `default_server`, so the host's other sites are
untouched. Once https works, uncomment the `Strict-Transport-Security` line.
Certbot renews by itself, but a certificate made with `certonly --webroot` is
only renewed on disk: nginx keeps serving the old one until it reloads, and
three months later browsers refuse the site. Give certbot the reload:

```bash
sudo install -m 755 /opt/shadowline/ops/maintenance/reload-nginx.sh /etc/letsencrypt/renewal-hooks/deploy/
sudo certbot renew --dry-run            # "all simulated renewals succeeded"
```

### The landing page

`https://<domain>/` is the public home page — what Shadowline is, before any
login, which Google's OAuth branding verification requires. It is static files
in `landing/`, which every deploy rsyncs to `/opt/shadowline/landing`, and the
host's nginx serves them from there: no container, nothing to build. The app
stays on `app.<domain>`.

1. Add the landing page's `listen 80` block (bare domain and `www.`) from
   `ops/nginx/vhost.example.conf`; reload nginx.
2. `sudo certbot certonly --webroot -w /var/www/html -d <domain> -d www.<domain>`
3. Add its two `listen 443 ssl` blocks with the certificate lines pointing at
   `/etc/letsencrypt/live/<domain>/`; `sudo nginx -t && sudo systemctl reload nginx`.
4. nginx (`www-data`) must be able to read `/opt/shadowline/landing`:
   `namei -l /opt/shadowline/landing/index.html` should show `r-x` for others
   on every directory. If `/opt/shadowline` is `drwx------`,
   `chmod o+rx /opt/shadowline /opt/shadowline/landing`.
5. Prove the domain is yours to Google: Search Console → Add property →
   **Domain** → `<domain>`, add the `TXT` record it gives at your registrar,
   Verify. Use the Google account that owns the Cloud project. One domain
   property covers `app.` and `www.` too. Wait a day before resubmitting the
   OAuth branding for verification.

Check: `curl -sI https://<domain>/` is `200`, and `curl -s https://<domain>/ |
grep -c 'Shadowline English'` is not 0.

### First start

Normally the first Jenkins deploy is the first start (section 3). To start by
hand before Jenkins exists, log in to the registry once and use the checkout's
commit as the tag:

```bash
cd /opt/shadowline/server
docker login sin.ocir.io -u '<namespace>/<user>'    # password: the Auth Token
                                    # <user> is the sign-in name, usually the email
export IMAGE_TAG=$(git rev-parse --short=7 HEAD)
docker compose config --images      # five names, sin.ocir.io/<namespace>/shadowline/…:<tag>
docker compose build                # the first build takes a while: Whisper is baked in
docker compose push api scoring web
sed -i '/^IMAGE_TAG=/d' .env && echo "IMAGE_TAG=$IMAGE_TAG" >> .env
docker compose up -d --no-build
docker compose ps                   # every service Up or healthy; seed and blobs-init Exited (0)
docker compose logs -f api          # "listening", no "refusing to start"
curl -fsS https://app.<domain>/healthz
```

Keycloak's admin console is not on the public host. When you need it:
`ssh -L 8081:127.0.0.1:8081 <server>` and open http://localhost:8081/admin/.
Write 127.0.0.1, not localhost: on a host where another container publishes
8081 on IPv6, `localhost` resolves to `::1` there and the tunnel lands on it.
Sign in with `KEYCLOAK_ADMIN` / `KEYCLOAK_ADMIN_PASSWORD` — that account lives
in the `master` realm, and the `shadowline` realm starts with no users at all.

## 3. Jenkins

`docs/ops-jenkins.md`. Jenkins publishes 8085 on loopback only and is reached
through `ci.<domain>`. Give it the registry login: **Manage Jenkins →
Credentials → Add**, kind *Username with password*, ID `ocir`, username
`<namespace>/<user>`, password the Auth Token.

On `main`, its Deploy stage, in `/opt/shadowline/server`:

1. builds the three images (api, workers, web) tagged with the commit;
2. pushes them to `$REGISTRY` — a failed push stops the deploy, so whatever
   runs is in the registry;
3. writes `IMAGE_TAG=<commit>` into `.env`;
4. `docker compose pull`, then `up -d --no-build`.

The first build pulls the CI images and Python packages (about 2 GB); later
builds reuse them.

## 4. After every first deploy: a smoke test

- `https://app.<domain>` loads over https, with no mixed-content warnings.
- Sign in with Google; register with an email, and the confirmation mail arrives.
- Practise a line: the take is scored, and both waves play.
- Tap a word; ask the tutor a question.
- Export a dub and play it.
- Console: upload a recording, watch it transcribe, publish a clip, see it in the library.
- Console → System: every part on the same version.
- The same on a phone.

## 5. Backups

`ops/backup/backup.sh`, nightly from a systemd timer, keeps:

| Where | What | How long |
|---|---|---|
| `/var/backups/shadowline` | both databases (plain-SQL dumps) | 14 days |
| `/var/backups/shadowline` | every file, as a tarball | the last 2 |
| object storage `db/` | both databases | 30 days |
| object storage `blobs/` | a mirror of every file — only new files upload each night | as long as the app has them |
| object storage `deleted/<night>/` | files the app deleted (a take, an account) | 7 days, then gone |

So a deleted account leaves the file backups within a week, and the database
dumps within a month. Two guards stop a mistake from destroying the copies: if
the volume is found with less than half the files the bucket has (a bad mount,
a fresh host), the mirror is refused and the night fails; and if tonight's
tarball is less than half of the last one, no older tarball is removed.

### Object storage (OCI, S3-compatible)

1. Oracle Console → **Storage → Buckets → Create bucket**, e.g.
   `shadowline-backups`, *Standard*, private (the default). Always Free covers
   20 GB.
2. Your user → **Customer secret keys → Generate secret key**. Note the access
   key and the secret — the secret is shown once.
3. On the server:

   ```bash
   sudo apt install rclone
   sudo mkdir -p /root/.config/rclone
   sudo tee /root/.config/rclone/rclone.conf > /dev/null <<'CONF'
   [oci]
   type = s3
   provider = Other
   access_key_id = <access key>
   secret_access_key = <secret>
   region = <region, e.g. ap-singapore-1>
   endpoint = https://<namespace>.compat.objectstorage.<region>.oraclecloud.com
   acl = private
   no_check_bucket = true
   CONF
   sudo chmod 600 /root/.config/rclone/rclone.conf
   sudo rclone lsd oci:                     # the bucket is listed

   echo 'RCLONE_REMOTE=oci:shadowline-backups' | sudo tee /etc/shadowline-backup.env
   # optional: a ping on success, so a failed night is noticed by its silence
   # echo 'HEALTHCHECK_URL=https://hc-ping.com/<uuid>' | sudo tee -a /etc/shadowline-backup.env
   sudo chmod 600 /etc/shadowline-backup.env
   ```

4. Run it once by hand and look:

   ```bash
   sudo /opt/shadowline/ops/backup/backup.sh
   sudo rclone ls oci:shadowline-backups/db
   sudo rclone size oci:shadowline-backups/blobs
   ```

5. Then nightly, from the timer beside the script (03:15 Vietnam time,
   whatever the server's time zone; Oracle's Ubuntu image has no cron):

   ```bash
   sudo cp /opt/shadowline/ops/backup/shadowline-backup.{service,timer} /etc/systemd/system/
   sudo systemctl daemon-reload
   sudo systemctl enable --now shadowline-backup.timer
   systemctl list-timers shadowline-backup.timer      # NEXT is tonight
   sudo systemctl start shadowline-backup.service     # one run now, as the timer would
   tail -3 /var/log/shadowline-backup.log             # "remote backup ok"
   ```

Every setting (`DB_KEEP_DAYS`, `BLOB_COPIES`, `REMOTE_DB_KEEP_DAYS`,
`DELETED_KEEP_DAYS`, …) has a default at the top of the script and can be
changed in `/etc/shadowline-backup.env`.

### Restoring

Restore once before you need to — on a spare machine, or a second checkout with
its own project name — so the steps are known to work.

```bash
cd /opt/shadowline/server
docker compose stop api importer notifier writer scoring cutting dubbing transcribing glossing keycloak

# The databases: from /var/backups/shadowline, or fetched from the bucket.
sudo rclone copy oci:shadowline-backups/db/shadowline-<stamp>.sql.gz .
sudo rclone copy oci:shadowline-backups/db/keycloak-<stamp>.sql.gz .
for db in shadowline keycloak; do
  docker compose exec -T postgres dropdb -U shadowline "$db"
  docker compose exec -T postgres createdb -U shadowline "$db"
  gunzip -c "$db-<stamp>.sql.gz" | docker compose exec -T postgres psql -q -U shadowline -d "$db"
done

# The files: the local tarball…
docker compose run --rm --no-deps -T --entrypoint tar api -xzf - -C /data/blobs < /var/backups/shadowline/blobs-<stamp>.tar.gz
# …or the mirror, straight into the volume (start the stack once first so it exists).
blobs="$(docker inspect "$(docker compose ps -aq api)" \
  --format '{{range .Mounts}}{{if eq .Destination "/data/blobs"}}{{.Source}}{{end}}{{end}}')"
sudo rclone copy oci:shadowline-backups/blobs "$blobs"
sudo chown -R 10001:10001 "$blobs"

docker compose up -d --no-build
```

## 6. Updating and rolling back

A merge to `main` deploys. Migrations run when the API starts and only go
forward, so:

- **Fastest, code only:** run the previous images again. Every deploy's images
  stay in the registry under their commit, so:

  ```bash
  cd /opt/shadowline/server
  sed -i 's/^IMAGE_TAG=.*/IMAGE_TAG=<previous commit>/' .env
  docker compose up -d --no-build          # pulls that tag if it is not here
  ```

  Then revert the commit on `main`, or the next deploy brings it back.
- **With a migration:** run `ops/backup/backup.sh` before merging. Older code
  on a newer schema may not work, so going back is the previous tag *and* the
  database dump taken before the deploy.

## 7. Upkeep

Deploys, backups and certificate renewals run by themselves. What is left:

**Old images.** Every deploy leaves a few GB of images behind (the workers'
image carries Whisper), and nothing removes them. A weekly timer removes images
and build cache that no container uses and that are older than two weeks;
rolling back further than that pulls the tag from the registry again:

```bash
sudo cp /opt/shadowline/ops/maintenance/docker-prune.{service,timer} /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now docker-prune.timer
```

**A look once a week**, or a monitor (UptimeRobot or the like) on `/healthz`
and `HEALTHCHECK_URL` for the backups (section 5) to do it for you:

```bash
cd /opt/shadowline/server
docker compose ps --format '{{.Service}}\t{{.Status}}'    # every service Up or healthy
curl -s https://app.<domain>/healthz
tail -2 /var/log/shadowline-backup.log                 # last night's "remote backup ok"
df -h /                                                # below 80%
systemctl list-timers shadowline-backup.timer docker-prune.timer certbot.timer
```

**Things that are easy to get wrong:**

- `/opt/shadowline` belongs to Jenkins: every deploy rsyncs the repository
  over it. Change code through `main`, never in place; `server/.env` is the one
  file there that is yours.
- `server/.env` is in no backup. Keep a copy in a password manager: without
  it a restored database cannot be opened, and every session is signed out.
- The registry's Auth Token is in two places — Jenkins' `ocir` credential, and
  `docker login` on the host for anything run by hand. Replace one, replace
  both.
- Jenkins' own state (jobs, credentials, build history) is the `jenkins_home`
  volume, not in the nightly backup either; `docs/ops-jenkins.md` has the
  command. Remade by hand, it is ten minutes.

## 8. On a shared host

Docker's published ports bypass the host's iptables: a container published on
`0.0.0.0` is reachable from anywhere the VCN allows, whatever INPUT says.
Shadowline publishes nothing beyond 127.0.0.1. Other projects on the same
machine should do the same, and the VCN should open only 22, 80 and 443 —
a database such as MongoDB on `0.0.0.0:27017` is otherwise one rule away from
the internet.
