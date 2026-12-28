package api_test

import (
	"context"
	"fmt"
	"os"
	"sync"
	"testing"
	"time"

	"github.com/shadowline/server/internal/db"
)

// Every harness gets a database of its own, but migrating each one from
// scratch, word bank and seeds included, made the package take longer than
// go test allows on the CI machine. So the package migrates one template once
// and each test copies it: CREATE DATABASE … TEMPLATE copies files rather than
// replaying SQL, and the copy is still a database nothing else touches.
var template struct {
	once sync.Once
	name string
	err  error
}

// migratedTemplate returns the name of a database holding the full schema,
// creating it the first time it is asked for.
func migratedTemplate(adminURL string) (string, error) {
	template.once.Do(func() {
		ctx := context.Background()
		name := fmt.Sprintf("shadowline_template_%d", time.Now().UnixNano())

		admin, err := db.Open(ctx, adminURL)
		if err != nil {
			template.err = fmt.Errorf("connect to %s: %w", adminURL, err)
			return
		}
		_, err = admin.Exec(ctx, "create database "+name)
		admin.Close()
		if err != nil {
			template.err = fmt.Errorf("create template database: %w", err)
			return
		}
		// Recorded before migrating, so TestMain drops it even if that fails.
		template.name = name

		pool, err := db.Open(ctx, replaceDatabase(adminURL, name))
		if err != nil {
			template.err = fmt.Errorf("connect to template database: %w", err)
			return
		}
		// Closed before any copy: Postgres refuses to copy a database that
		// still has a session open on it.
		defer pool.Close()
		if err := db.Migrate(ctx, pool); err != nil {
			template.err = fmt.Errorf("migrate template database: %w", err)
		}
	})
	return template.name, template.err
}

func TestMain(m *testing.M) {
	code := m.Run()
	if template.name != "" {
		ctx := context.Background()
		if admin, err := db.Open(ctx, os.Getenv("TEST_DATABASE_URL")); err == nil {
			_, _ = admin.Exec(ctx, "drop database if exists "+template.name+" with (force)")
			admin.Close()
		}
	}
	os.Exit(code)
}
