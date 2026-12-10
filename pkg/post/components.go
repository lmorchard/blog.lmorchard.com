package post

import (
	"bytes"
	"fmt"
	"strings"

	"github.com/PuerkitoBio/goquery"
	xhtml "golang.org/x/net/html"
)

// ComponentContext carries metadata available to server-side custom element handlers.
type ComponentContext struct {
	BaseURL  string
	PostPath string
	FilePath string
}

// ComponentHandler transforms a matched custom element node in-place within the parsed HTML DOM.
type ComponentHandler func(el *goquery.Selection, ctx ComponentContext) error

// ComponentRegistry holds server-side custom element handlers keyed by lowercase tag name.
type ComponentRegistry struct {
	handlers map[string]ComponentHandler
	order    []string
}

// NewComponentRegistry creates a registry with the given built-in server-side components.
func NewComponentRegistry() *ComponentRegistry {
	return &ComponentRegistry{
		handlers: make(map[string]ComponentHandler),
	}
}

// Register adds or replaces a handler for a custom element tag name (e.g. "pull-quote").
func (r *ComponentRegistry) Register(tagName string, handler ComponentHandler) {
	key := strings.ToLower(strings.TrimSpace(tagName))
	if _, exists := r.handlers[key]; !exists {
		r.order = append(r.order, key)
	}
	r.handlers[key] = handler
}

// Tags returns all registered custom element tag names in registration order.
func (r *ComponentRegistry) Tags() []string {
	out := make([]string, len(r.order))
	copy(out, r.order)
	return out
}

// Process expands all registered server-side custom elements in doc, then runs
// structural post-passes (such as wrapping .pullquote elements in .pullquote-flow).
func (r *ComponentRegistry) Process(doc *goquery.Document, ctx ComponentContext) error {
	for _, tag := range r.order {
		handler := r.handlers[tag]
		var handlerErr error
		doc.Find(tag).EachWithBreak(func(_ int, s *goquery.Selection) bool {
			if err := handler(s, ctx); err != nil {
				handlerErr = fmt.Errorf("component <%s>: %w", tag, err)
				return false
			}
			return true
		})
		if handlerErr != nil {
			return handlerErr
		}
	}

	wrapPullquotes(doc)
	return nil
}

// DefaultComponentRegistry is the registry used during post builds.
var DefaultComponentRegistry = func() *ComponentRegistry {
	r := NewComponentRegistry()
	r.Register("pull-quote", renderPullQuote)
	return r
}()

// renderPullQuote expands <pull-quote [side="left|right"] [cite="..."]>...</pull-quote>
// into an editorial <aside class="pullquote [left]"> element.
// Inner content is rendered through goldmark if it isn't already wrapped in block HTML.
func renderPullQuote(el *goquery.Selection, _ ComponentContext) error {
	rawInner, err := el.Html()
	if err != nil {
		return err
	}

	innerTrimmed := strings.TrimSpace(rawInner)
	renderedInner := innerTrimmed
	if innerTrimmed != "" && !startsWithBlockTag(innerTrimmed) {
		var buf bytes.Buffer
		if err := mdRenderer.Convert([]byte(innerTrimmed), &buf); err != nil {
			return err
		}
		renderedInner = strings.TrimSpace(buf.String())
	}

	classes := []string{"pullquote"}
	if side, ok := el.Attr("side"); ok {
		switch strings.ToLower(strings.TrimSpace(side)) {
		case "left":
			classes = append(classes, "left")
		case "right", "":
			// default is right-floated
		}
	}
	if extraClass, ok := el.Attr("class"); ok {
		for _, c := range strings.Fields(extraClass) {
			if c != "pullquote" && (c != "left" || len(classes) == 1) {
				classes = append(classes, c)
			}
		}
	}

	var out strings.Builder
	out.WriteString(`<aside class="`)
	out.WriteString(strings.Join(classes, " "))
	out.WriteString(`">`)
	out.WriteString("\n")
	out.WriteString(renderedInner)
	if cite, ok := el.Attr("cite"); ok && strings.TrimSpace(cite) != "" {
		out.WriteString("\n<cite>")
		out.WriteString(xhtml.EscapeString(strings.TrimSpace(cite)))
		out.WriteString("</cite>")
	}
	out.WriteString("\n</aside>")

	el.ReplaceWithHtml(out.String())
	return nil
}

func startsWithBlockTag(s string) bool {
	lower := strings.ToLower(s)
	for _, prefix := range []string{"<p>", "<p ", "<blockquote", "<ul", "<ol", "<div"} {
		if strings.HasPrefix(lower, prefix) {
			return true
		}
	}
	return false
}

// wrapPullquotes groups each top-level .pullquote element with its immediately
// following prose siblings into a <div class="pullquote-flow"> container so
// CSS float wrapping works inside the .content-grid layout.
func wrapPullquotes(doc *goquery.Document) {
	body := doc.Find("body")
	if body.Length() == 0 {
		return
	}
	bodyNode := body.Get(0)

	isBreakElement := func(n *xhtml.Node) bool {
		if n.Type != xhtml.ElementNode {
			return false
		}
		switch n.Data {
		case "h1", "h2", "h3", "h4", "h5", "h6", "figure", "pre", "hr", "nav", "section":
			return true
		}
		for _, attr := range n.Attr {
			if attr.Key == "class" {
				for _, cls := range strings.Fields(attr.Val) {
					if cls == "pullquote" || cls == "pullquote-flow" || cls == "wide" || cls == "fullwidth" {
						return true
					}
				}
			}
		}
		return false
	}

	hasClass := func(n *xhtml.Node, target string) bool {
		if n.Type != xhtml.ElementNode {
			return false
		}
		for _, attr := range n.Attr {
			if attr.Key == "class" {
				for _, cls := range strings.Fields(attr.Val) {
					if cls == target {
						return true
					}
				}
			}
		}
		return false
	}

	for child := bodyNode.FirstChild; child != nil; {
		next := child.NextSibling
		if hasClass(child, "pullquote") {
			wrapper := &xhtml.Node{
				Type: xhtml.ElementNode,
				Data: "div",
				Attr: []xhtml.Attribute{{Key: "class", Val: "pullquote-flow"}},
			}
			bodyNode.InsertBefore(wrapper, child)
			bodyNode.RemoveChild(child)
			wrapper.AppendChild(child)

			// Pull in following prose siblings (paragraphs, lists, blockquotes)
			// up to the next heading, figure, wide block, or another pullquote.
			cur := next
			for cur != nil {
				after := cur.NextSibling
				if cur.Type == xhtml.CommentNode && strings.TrimSpace(cur.Data) == "more" {
					break
				}
				if isBreakElement(cur) {
					break
				}
				if cur.Type == xhtml.ElementNode || cur.Type == xhtml.TextNode {
					bodyNode.RemoveChild(cur)
					wrapper.AppendChild(cur)
				} else {
					break
				}
				cur = after
			}
			child = cur
		} else {
			child = next
		}
	}
}
