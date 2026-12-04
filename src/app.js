(() => {
  'use strict';

  const toc = document.querySelector('.toc');
  const links = [...toc.querySelectorAll('.toc-list a')];
  const sections = links.map((link) => document.querySelector(link.hash));

  if ('IntersectionObserver' in window) {
    const visible = new Set();
    const observer = new IntersectionObserver((entries) => {
      for (const { target, isIntersecting } of entries) {
        if (isIntersecting) visible.add(target);
        else visible.delete(target);
      }
      const current = sections.find((section) => visible.has(section));
      links.forEach((link, index) => {
        if (sections[index] === current) link.setAttribute('aria-current', 'location');
        else link.removeAttribute('aria-current');
      });
    }, { rootMargin: '-30% 0px -55% 0px' });
    sections.forEach((section) => observer.observe(section));
  }

  function openLinkedDetails() {
    if (location.hash === '#push-pull') document.getElementById('push-pull').open = true;
  }
  window.addEventListener('hashchange', openLinkedDetails);
  document.querySelector('a[href="#push-pull"]').addEventListener('click', () => {
    document.getElementById('push-pull').open = true;
  });
  openLinkedDetails();

  const menuToggle = document.querySelector('.mobile-menu-toggle');
  const menu = document.getElementById('mobile-menu');
  const searchToggle = document.getElementById('mobile-search-toggle');
  const searchDialog = document.getElementById('mobile-search');
  const desktop = matchMedia('(min-width: 1024px)');
  const forms = [...document.querySelectorAll('[data-price-search]')];

  function showMenu(open) {
    menu.hidden = !open;
    menuToggle.setAttribute('aria-expanded', String(open));
  }

  menuToggle.addEventListener('click', () => showMenu(menu.hidden));
  menu.querySelector('.mobile-menu-backdrop').addEventListener('click', () => {
    showMenu(false);
    menuToggle.focus();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !menu.hidden) {
      showMenu(false);
      menuToggle.focus();
    }
  });
  searchToggle.addEventListener('click', () => {
    showMenu(false);
    searchDialog.showModal();
    searchDialog.querySelector('input').focus();
  });
  document.getElementById('mobile-search-close').addEventListener('click', () => searchDialog.close());
  searchDialog.addEventListener('click', (event) => {
    if (event.target === searchDialog && event.clientX < searchDialog.getBoundingClientRect().left) searchDialog.close();
  });
  desktop.addEventListener('change', () => {
    showMenu(false);
    searchDialog.close();
  });
  const status = document.getElementById('search-status');
  const statusQuery = document.getElementById('search-query');
  const reset = document.getElementById('search-reset');
  const empty = document.getElementById('search-empty');
  const details = [...document.querySelectorAll('.price-details')];
  const normalize = (text) => text.toLowerCase().replaceAll('ё', 'е').replaceAll('×', 'x');
  const tables = [...document.querySelectorAll('[data-price-table]')].map((element) => {
    const label = element.querySelector('caption').textContent;
    const rows = [...element.querySelectorAll('tbody tr')].map((row) => ({
      row,
      text: normalize([label, row.textContent, row.dataset.searchTerms].join(' ')),
    }));
    return { element, rows };
  });
  let savedDetails;

  function apply(query) {
    const terms = normalize(query.trim()).split(/\s+/).filter(Boolean);
    const active = terms.length > 0;
    if (active && !savedDetails) savedDetails = new Map(details.map((item) => [item, item.open]));

    toc.classList.toggle('is-searching', active);
    status.hidden = !active;
    statusQuery.textContent = query.trim();
    forms.forEach((form) => { form.elements.q.value = query; });

    for (const { element, rows } of tables) {
      for (const { row, text } of rows) row.hidden = !terms.every((term) => text.includes(term));
      element.hidden = rows.every(({ row }) => row.hidden);
    }
    for (const item of details) {
      item.hidden = active && !item.querySelector('[data-price-table]:not([hidden])');
      if (savedDetails) item.open = active ? !item.hidden : savedDetails.get(item);
    }
    for (const section of sections) {
      section.hidden = active && !section.querySelector('[data-price-table]:not([hidden])');
    }
    empty.hidden = !active || sections.some((section) => !section.hidden);
    if (!active) savedDetails = undefined;
  }

  for (const form of forms) {
    const input = form.elements.q;
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      apply(input.value);
      searchDialog.close();
      if (input.value.trim()) toc.scrollIntoView({ block: 'start' });
    });
    input.addEventListener('input', () => {
      if (!input.value.trim()) apply('');
    });
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') apply('');
    });
  }
  reset.addEventListener('click', () => {
    apply('');
    (desktop.matches ? forms[0].elements.q : searchToggle).focus();
  });

  const query = new URLSearchParams(location.search).get('q');
  if (query) apply(query);
})();
