/**
 * 工具栏上方的页面切换器：搜索、分组列表、启动参数
 *
 * 只处理 DOM 和输入，启动页面由 Host 注入的 onLaunch 完成
 */

import type { PageEntry, PageGroup } from '../pageIndex';
import { filterGroups, joinUrl, parseQuery, parseRoute, searchTerm } from '../pageIndex';
import { element } from './dom';

export interface PageSwitcherOptions {
  groups: PageGroup[];
  /** 当前路由，形如 "pages/a/a?id=1" */
  current: string;
  /** 打开面板的按钮：同步 aria-expanded，关闭后还焦点 */
  trigger: HTMLElement;
  onLaunch: (url: string) => void;
}

export class PageSwitcher {
  readonly el: HTMLElement;
  private readonly backdrop: HTMLElement;
  private readonly list: HTMLElement;
  private readonly search: HTMLInputElement;
  private readonly queryInput: HTMLInputElement;
  private readonly paths = new Set<string>();
  private visible: PageEntry[] = [];
  private highlight = -1;
  private route = '';
  private opened = false;

  constructor(anchor: HTMLElement, private readonly options: PageSwitcherOptions) {
    this.route = options.current;
    for (const group of options.groups) {
      for (const page of group.pages) this.paths.add(page.path);
    }

    this.el = element('div', 'wxa-page-switcher is-hidden');
    this.el.setAttribute('role', 'dialog');
    this.el.setAttribute('aria-label', '切换页面');

    const searchWrap = element('div', 'wxa-page-switcher-search-wrap');
    this.search = document.createElement('input');
    this.search.className = 'wxa-page-switcher-search';
    this.search.placeholder = '搜索页面，也可输入 路径?参数';
    this.search.setAttribute('aria-label', '搜索页面');
    searchWrap.appendChild(this.search);

    this.list = element('div', 'wxa-page-switcher-list');
    this.list.setAttribute('role', 'listbox');

    const footer = element('div', 'wxa-page-switcher-footer');
    footer.appendChild(element('span', '', '启动参数'));
    this.queryInput = document.createElement('input');
    this.queryInput.className = 'wxa-page-switcher-query';
    this.queryInput.placeholder = 'id=1&from=share';
    this.queryInput.setAttribute('aria-label', '启动参数');
    footer.appendChild(this.queryInput);

    this.el.append(searchWrap, this.list, footer);
    // 铺满视口的透明遮罩：点击手机页面（iframe 里的事件不会冒泡到宿主）也能关闭面板
    this.backdrop = element('div', 'wxa-page-switcher-backdrop is-hidden');
    this.backdrop.addEventListener('mousedown', () => this.close());
    anchor.append(this.backdrop, this.el);

    this.search.addEventListener('input', () => this.render());
    this.list.addEventListener('click', event => {
      if (!(event.target instanceof Element)) return;
      const item = event.target.closest<HTMLElement>('.wxa-page-switcher-item');
      if (item?.dataset.path) this.launch(item.dataset.path);
    });
    this.list.addEventListener('mouseover', event => {
      if (!(event.target instanceof Element)) return;
      const index = event.target.closest<HTMLElement>('.wxa-page-switcher-item')?.dataset.index;
      if (index === undefined) return;
      this.highlight = Number(index);
      this.paintHighlight(false);
    });
  }

  get isOpen(): boolean {
    return this.opened;
  }

  open() {
    if (this.opened) return;
    this.opened = true;
    this.search.value = '';
    this.queryInput.value = new URLSearchParams(parseRoute(this.route).query).toString();
    this.el.classList.remove('is-hidden');
    this.backdrop.classList.remove('is-hidden');
    this.options.trigger.setAttribute('aria-expanded', 'true');
    this.render();
    document.addEventListener('mousedown', this.onDocumentDown, true);
    document.addEventListener('keydown', this.onDocumentKey, true);
    this.search.focus();
  }

  close(options: { focus?: boolean } = {}) {
    if (!this.opened) return;
    this.opened = false;
    this.el.classList.add('is-hidden');
    this.backdrop.classList.add('is-hidden');
    this.options.trigger.setAttribute('aria-expanded', 'false');
    document.removeEventListener('mousedown', this.onDocumentDown, true);
    document.removeEventListener('keydown', this.onDocumentKey, true);
    if (options.focus) this.options.trigger.focus();
  }

  toggle() {
    if (this.opened) this.close({ focus: true });
    else this.open();
  }

  /** 路由变化后同步「当前页」标记，不打断正在输入的搜索词 */
  setCurrent(route: string) {
    this.route = route;
    const { path } = parseRoute(route);
    for (const item of Array.from(this.list.querySelectorAll<HTMLElement>('.wxa-page-switcher-item'))) {
      item.classList.toggle('is-current', item.dataset.path === path);
    }
  }

  private render() {
    const previous = this.visible[this.highlight]?.path;
    const currentPath = parseRoute(this.route).path;
    const groups = filterGroups(this.options.groups, searchTerm(this.search.value));
    this.visible = groups.flatMap(group => group.pages);

    const fragment = document.createDocumentFragment();
    let index = 0;
    for (const group of groups) {
      fragment.appendChild(element('div', 'wxa-page-switcher-group', group.name));
      for (const page of group.pages) {
        const item = element('div', 'wxa-page-switcher-item');
        item.dataset.path = page.path;
        item.dataset.index = String(index);
        item.setAttribute('role', 'option');
        if (page.path === currentPath) item.classList.add('is-current');
        item.appendChild(element('span', 'wxa-page-switcher-path', page.path));
        if (page.tab) item.appendChild(element('span', 'wxa-page-switcher-tab', 'tab'));
        if (page.title) item.appendChild(element('span', 'wxa-page-switcher-title', page.title));
        fragment.appendChild(item);
        index++;
      }
    }
    if (!this.visible.length) fragment.appendChild(element('div', 'wxa-page-switcher-empty', '没有匹配的页面'));
    this.list.replaceChildren(fragment);

    // 刚打开时高亮当前页，直接回车就是把新参数应用到当前页
    const found = this.visible.findIndex(page => page.path === (previous || currentPath));
    this.highlight = this.visible.length ? (found >= 0 ? found : 0) : -1;
    this.paintHighlight(true);
  }

  private paintHighlight(scroll: boolean) {
    const items = this.list.querySelectorAll<HTMLElement>('.wxa-page-switcher-item');
    items.forEach((item, index) => {
      const active = index === this.highlight;
      item.classList.toggle('is-highlighted', active);
      item.setAttribute('aria-selected', String(active));
      if (active && scroll) item.scrollIntoView({ block: 'nearest' });
    });
  }

  private moveHighlight(delta: number) {
    if (!this.visible.length) return;
    this.highlight = (this.highlight + delta + this.visible.length) % this.visible.length;
    this.paintHighlight(true);
  }

  /** 搜索框里输入了完整路径时优先用它，否则打开高亮行 */
  private handleEnter() {
    const typed = parseRoute(this.search.value);
    if (typed.path && this.paths.has(typed.path)) {
      const query = Object.keys(typed.query).length ? typed.query : parseQuery(this.queryInput.value);
      this.launch(typed.path, query);
      return;
    }
    const page = this.visible[this.highlight] ?? this.visible[0];
    if (page) this.launch(page.path, parseQuery(this.queryInput.value));
  }

  private launch(path: string, query: Record<string, string> = parseQuery(this.queryInput.value)) {
    const url = joinUrl(path, query);
    this.close({ focus: true });
    this.options.onLaunch(url);
  }

  private readonly onDocumentDown = (event: MouseEvent) => {
    const target = event.target as Node | null;
    if (target && (this.el.contains(target) || this.options.trigger.contains(target))) return;
    this.close();
  };

  private readonly onDocumentKey = (event: KeyboardEvent) => {
    if (event.isComposing) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      this.close({ focus: true });
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      this.moveHighlight(event.key === 'ArrowDown' ? 1 : -1);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      this.handleEnter();
    }
  };
}