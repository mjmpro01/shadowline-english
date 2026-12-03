package questions

import "github.com/shadowline/server/internal/config"

// SourcesFrom are the sources the configuration sets up, each on or off.
func SourcesFrom(cfg config.Config) []Source {
	return []Source{
		&RedditSource{
			ClientID: cfg.RedditClientID, ClientSecret: cfg.RedditClientSecret,
			Username: cfg.RedditUsername, Subreddits: cfg.RedditSubreddits,
		},
		&StackExchangeSource{Sites: cfg.StackExchangeSites, Key: cfg.StackExchangeKey},
		&SearchConsoleSource{CredentialsFile: cfg.SearchConsoleKey, Site: cfg.SearchConsoleSite},
	}
}

// Setting names what a source needs set, for the console to say so.
var Setting = map[string]string{
	Reddit:        "REDDIT_CLIENT_ID, REDDIT_CLIENT_SECRET, REDDIT_USERNAME",
	StackExchange: "STACKEXCHANGE_SITES",
	SearchConsole: "GSC_CREDENTIALS_FILE, GSC_SITE",
}
