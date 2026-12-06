import { useEffect } from "react";

const SITE_NAME = "Max's Picks";
const SITE_URL = "https://littlepupgoodies.com";

function setMeta(selector: string, attr: "content" | "href", value: string, create: () => HTMLElement) {
  let el = document.head.querySelector(selector) as HTMLElement | null;
  if (!el) {
    el = create();
    document.head.appendChild(el);
  }
  el.setAttribute(attr, value);
}

/**
 * Gives each page its own title, description and canonical address. Search engines that run
 * the page's script read these; the blog pages are rendered on the server and set their own.
 */
export function usePageMeta(title: string | null, description?: string | null) {
  useEffect(() => {
    if (!title) return;
    const full = title === SITE_NAME ? `${SITE_NAME} | Little Pup Goodies` : `${title} | ${SITE_NAME}`;
    document.title = full;
    const url = SITE_URL + window.location.pathname;
    setMeta('link[rel="canonical"]', "href", url, () => Object.assign(document.createElement("link"), { rel: "canonical" }));
    setMeta('meta[property="og:title"]', "content", full, () => {
      const m = document.createElement("meta");
      m.setAttribute("property", "og:title");
      return m;
    });
    setMeta('meta[property="og:url"]', "content", url, () => {
      const m = document.createElement("meta");
      m.setAttribute("property", "og:url");
      return m;
    });
    if (description) {
      const d = description.length > 160 ? description.slice(0, 157).replace(/\s+\S*$/, "") + "..." : description;
      setMeta('meta[name="description"]', "content", d, () => Object.assign(document.createElement("meta"), { name: "description" }));
      setMeta('meta[property="og:description"]', "content", d, () => {
        const m = document.createElement("meta");
        m.setAttribute("property", "og:description");
        return m;
      });
    }
  }, [title, description]);
}
