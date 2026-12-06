// Command export-articles renders the blog (blog/articles) with the site's
// markdown pipeline and writes it as JSON for the Cloudflare Worker, plus a
// copy of each article's images for the Worker's static assets.
//
//	go run ./cmd/export-articles -in ../blog/articles -out ../cloudflare/src/generated/articles.json -assets ../cloudflare/dist/__articles
package main

import (
	"encoding/json"
	"flag"
	"io"
	"log"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/tomandrieu/blog-api/services"
)

type exported struct {
	Slug         string `json:"slug"`
	Title        string `json:"title"`
	Excerpt      string `json:"excerpt"`
	Content      string `json:"content"`
	CoverImage   string `json:"coverImage"`
	PublishedAt  string `json:"publishedAt"`
	ReadingTime  int    `json:"readingTime"`
	Lang         string `json:"lang"`
	Visibility   string `json:"visibility"`
	PasswordHash string `json:"passwordHash,omitempty"`
}

var imageExt = map[string]bool{".jpg": true, ".jpeg": true, ".png": true, ".gif": true, ".webp": true, ".svg": true}

func main() {
	in := flag.String("in", "../blog/articles", "articles directory")
	out := flag.String("out", "../cloudflare/src/generated/articles.json", "JSON output")
	assets := flag.String("assets", "", "directory receiving the article images (optional)")
	flag.Parse()

	log.SetOutput(io.Discard) // the article service is chatty
	svc := services.NewArticleService(*in)
	log.SetOutput(os.Stderr)

	var list []exported
	for _, a := range svc.AllArticlesFull() {
		list = append(list, exported{
			Slug: a.Slug, Title: a.Title, Excerpt: a.Excerpt, Content: a.Content,
			CoverImage: a.CoverImage, PublishedAt: a.PublishedAt.UTC().Format(time.RFC3339),
			ReadingTime: a.ReadingTime, Lang: a.Lang, Visibility: a.Visibility, PasswordHash: a.PasswordHash,
		})
	}
	if list == nil {
		list = []exported{}
	}
	b, err := json.MarshalIndent(list, "", " ")
	if err != nil {
		log.Fatal(err)
	}
	if err := os.MkdirAll(filepath.Dir(*out), 0o755); err != nil {
		log.Fatal(err)
	}
	if err := os.WriteFile(*out, b, 0o644); err != nil {
		log.Fatal(err)
	}
	log.Printf("export-articles: %d articles -> %s", len(list), *out)

	if *assets == "" {
		return
	}
	entries, err := os.ReadDir(*in)
	if err != nil {
		log.Fatal(err)
	}
	n := 0
	for _, d := range entries {
		if !d.IsDir() {
			continue
		}
		files, _ := os.ReadDir(filepath.Join(*in, d.Name()))
		for _, f := range files {
			if f.IsDir() || !imageExt[strings.ToLower(filepath.Ext(f.Name()))] {
				continue
			}
			src := filepath.Join(*in, d.Name(), f.Name())
			dst := filepath.Join(*assets, d.Name(), f.Name())
			if err := os.MkdirAll(filepath.Dir(dst), 0o755); err != nil {
				log.Fatal(err)
			}
			data, err := os.ReadFile(src)
			if err != nil {
				log.Fatal(err)
			}
			if err := os.WriteFile(dst, data, 0o644); err != nil {
				log.Fatal(err)
			}
			n++
		}
	}
	log.Printf("export-articles: %d images -> %s", n, *assets)
}
