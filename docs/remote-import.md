# Auto import from a file server

Videos dropped on a file server become published clips with nobody cutting
them by hand. The **importer** (`server/cmd/importer`, the `importer` service
in compose) looks at the server's inbox every few minutes. For each new video
it:

1. **Takes it**: moves it to the processing folder and copies it into storage
   as an upload of its own.
2. **Has it transcribed** by the transcriber worker, like any upload from the
   console.
3. **Cuts it**: one clip per line (`server/internal/autocut`), at sentence ends
   and pauses, never longer than 30 seconds. Captions and IPA come from the
   transcript, and the clips are published straight away in the series named
   by the folder. A song in the `music` folder is not cut: it becomes one clip
   of the whole video (see [Songs](#songs-the-music-folder)).
4. **Waits for the cutter** to make each clip's sound and picture.
5. **Moves the file to done**, or to failed with a note saying why.

## Setting it up

In the console, open **Auto import**.

1. Choose **SFTP** (over SSH, usually port 22) or **FTPS** (FTP over TLS:
   explicit on port 21, or implicit on port 990). Enter the host, the port and
   the username.
   - SFTP signs in with a password or a private key (OpenSSH or PEM, without a
     passphrase).
   - FTPS signs in with a password.
2. Press **Test the connection**. The test reaches the server, signs in, reads
   the inbox and writes a probe file in each of the other three folders,
   making any folder that is missing. It shows each step and any videos
   waiting. Nothing is moved.
3. **SFTP only:** the first test stops at the server's host key and shows its
   fingerprint. Compare it with the one the server's administrator gives you
   (on the server: `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub`), then
   press **Trust this server** and test again. From then on the importer only
   connects while the key is the same.
4. Press **Save**. The importer picks the settings up on its next look; it
   does not need restarting.

The password or key is sealed in the database with AES-256-GCM, under a key
derived from `SESSION_SECRET`. It is never shown again or sent back to the
browser: leaving the field empty keeps it. If `SESSION_SECRET` changes, enter
the secret again.

## Folders

```
/inbox/<Series>/<Episode>.mp4       drop videos here, one folder per series
/inbox/<Episode>.mp4                straight in the inbox: the default series
/processing/<Series>/<Episode>.mp4  taken, being transcribed and cut
/done/<Series>/<Episode>.mp4        published
/failed/<Series>/<Episode>.mp4      gave up; <Episode>.mp4.txt says why
/inbox/music/<Song>.mp4             a song: published whole, as one clip
```

The folder names can be changed in the console. Processing, done and failed
cannot be inside the inbox, where they would be read as series.

- **Series:** the folder's name, created if there is none by that name.
- **Episode:** the file's name without its extension, with underscores read as
  spaces (`Episode_01.mp4` becomes "Episode 01").
- **Clips:** numbered "Clip N", following any already in the series.
- **File types:** `.mp4`, `.m4v`, `.mov`, `.webm`, `.mkv`, `.mp3`, `.m4a` and
  `.wav`, up to 2 GB.
- **Uploads still in progress:** a file whose size is still changing is left
  for the next look.

To try a failed file again, move it from `failed` back into the inbox and
delete its `.txt`.

## Songs: the music folder

Videos in the inbox's `music` folder are songs, to be sung through
karaoke-style rather than shadowed a line at a time. Each one becomes **one
clip of the whole video** instead of a clip per line.

- **The folder:** `music` in any case (`/inbox/music`, `/inbox/Music`). It is
  a fixed name (`importer.MusicFolder` in `server/internal/importer`), not a
  console setting. The series is the folder's name as written, so
  `/inbox/Music/<Song>.mp4` goes to the series "Music".
- **The clip:** named after the episode (`Let_It_Be.mp4` becomes "Let It
  Be"), from 0 to the end of the video, published straight away like any
  import.
- **Captions:** the lyrics from the transcript, a line at a time, cut the same
  way as other imports' lines. An instrumental with no words is still
  published, with no captions.
- **Length:** the transcriber measures each recording (with `ffprobe`) when it
  transcribes it. A recording transcribed before lengths were measured ends
  with its last word. One with neither a length nor words goes to `failed`.
- **Too long:** a clip can be at most 6 minutes (`MaxClipSeconds`; the
  console's studio keeps to the same limit). A longer song goes to `failed`
  with a note saying it is longer than 6 minutes. To use it, trim it, or move
  it to another folder to have it cut a line at a time.

**Cut automatically** in the console follows the same rule for a recording
imported from the music folder.

## A script beside the video

A video made from a written dialogue (such as the
[Giao tiếp đời sống](conversation-video-prompts.md) videos generated in
ChatGPT) can bring its script along: a text file with the same name, ending in
`.txt`, in the same folder. The video then becomes a **video dialogue in Hội
thoại**, not a series in the Library.

```
/inbox/Giao tiếp - Quán cà phê/01 Gọi đồ uống.mp4
/inbox/Giao tiếp - Quán cà phê/01 Gọi đồ uống.txt
```

- **The format:** UTF-8, one spoken line a row,
  `Speaker: English line | Vietnamese meaning` (the meaning is optional).
  Header rows describe the dialogue: `# level: A1` (A1–B2, A2 when left out),
  `# situation: …` (in Vietnamese) and `# phrases: a · b · c` (the phrases to
  copy into a phrasebook). Other rows starting with `#`, and blank rows, are
  skipped. At most 20 KB.
- **The dialogue:**
  - the title is the file name after its number ("01 Gọi đồ uống" is "Gọi đồ
    uống", listed first);
  - the topic is the folder name after "Giao tiếp - ";
  - the first person to speak is side A and everyone else side B, each line
    keeping its speaker's name.
  - A script that is not a dialogue (one person only, or more than 20 lines)
    goes to `failed`, saying why.
- **The clips:** the video is cut **one clip per line of the script**, in the
  script's own words with their meaning. The transcript is used only to find
  where each line is said. The clips are of kind `dialogue`: they are not in
  the Library, the search or the studio, and the recording is not published as
  an episode.
- **Published once cut:** the dialogue stays a draft until every clip has its
  sound and picture, then it is published and the file moves to `done`.
  Importing the same recording again rewrites the same dialogue.
- **For the learner:** each line plays from its clip in an upright frame. When
  the learner plays one side, their lines play muted while they say them over
  the character, and the app counts the words it heard.
- **In the console:** a video dialogue's words and meanings can be corrected,
  but its lines cannot be added, removed or moved, since each is a clip.
- **When the voice drifts:** a generated voice sometimes drops or changes a
  word. The video is cut only when at least 85% of the script's words are
  heard, and at least 60% of each line. Otherwise it goes to `failed`, and the
  note names the lines that drifted, such as
  `line 4 heard 40%: "Can I get it to go?"`. Make that video again and drop it
  back in the inbox.
- **Matching:** case and punctuation are ignored. Short forms count as their
  long forms ("it's" and "it is", "gonna" and "going to"). Numbers written as
  digits count as words ("$4.50" and "four … fifty", "305" and "three oh
  five"). Long words get a letter's slack.
- **Without a script:** a video is cut from its transcript into the Library,
  as before.

## When the file server is down

Cutting needs only the database, so the importer cuts and publishes whatever
is already transcribed even while the file server refuses connections. What
needs the server waits for it: taking new files, and moving files to `done` or
to `failed` (a recording that cannot be transcribed is failed only once its
file can be moved and its note written).

In the console, **Uploads** offers **Cut automatically** on an imported
recording whose words are in and which has no clips yet: it does the
importer's cut straight away. A video with no sound track fails transcription
saying so; download it again with its audio.

## Running it

The importer runs from the API's image, with the same `.env` and the same
storage volume:

```sh
docker compose up -d importer          # with everything else, normally
docker compose logs -f importer        # what it is doing
docker compose run --rm importer --once  # one pass by hand
```

It beats like the workers, so the console's **System** page shows whether it
is running. Until a server is set up in the console, it waits and says so in
its log.

- **Firewall:** the API host must be able to reach the file server.
  - SFTP needs only port 22.
  - FTPS also needs the server's passive data ports, a range the server's
    configuration sets.
- **TLS certificate:** FTPS checks the server's certificate. Tick **Skip the
  certificate check** only for a server with a self-signed certificate on a
  network you trust.

## Trying it locally

`go run ./cmd/sftp-fixture` (in `server/`) runs an SFTP server in memory on
`127.0.0.1:2222`. Its user is `shadow` with the password `line-of-sight`, and
it has two videos in its inbox. The browser tests use the same server.

Tests:

- **Go:**
  - `internal/remote`: SFTP over a real SSH handshake. FTPS runs only when
    `FTPS_TEST_ADDR` points at a server.
  - `internal/importer`: the whole flow, against an in-memory server and over
    SFTP, songs from the music folder included.
  - `internal/api/remoteimport_test.go`: the settings, the connection test and
    **Cut automatically**.
- **Python:** `scoring/tests/test_transcriber.py` checks a recording's length
  is measured.
- **Browser:** `app/e2e/console/import.spec.ts`.
