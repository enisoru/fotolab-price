function mountPriceNavigation(root) {
  const links = [...root.querySelectorAll(".toc-list a")];
  const anchors = links.map((link) => ({ link, section: root.querySelector(link.hash) }));
  const visible = /* @__PURE__ */ new Set();
  const observer = typeof IntersectionObserver === "undefined" ? void 0 : new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      if (isIntersecting) visible.add(target);
      else visible.delete(target);
    }
    const current = anchors.find(({ section }) => section && visible.has(section));
    for (const { link } of anchors) {
      if (link === current?.link) link.setAttribute("aria-current", "location");
      else link.removeAttribute("aria-current");
    }
  }, { rootMargin: "-30% 0px -55% 0px" });
  for (const { section } of anchors) {
    if (section) observer?.observe(section);
  }
  const listeners = new AbortController();
  const pushPull = root.querySelector("#push-pull");
  const openPushPull = () => {
    if (pushPull) pushPull.open = true;
  };
  const openLinkedDetails = () => {
    if (window.location.hash === "#push-pull") openPushPull();
  };
  root.querySelector('a[href="#push-pull"]')?.addEventListener("click", openPushPull, { signal: listeners.signal });
  window.addEventListener("hashchange", openLinkedDetails, { signal: listeners.signal });
  openLinkedDetails();
  return () => {
    observer?.disconnect();
    listeners.abort();
  };
}
export {
  mountPriceNavigation
};
