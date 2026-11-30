/**
 * 页面索引与路由字符串的纯函数，供工具栏的页面切换器使用
 *
 * 不依赖 DOM：分组、标题、tab 标记、query 解析都可以单独测试
 */

import type { AppInfo } from '../types';

export interface PageEntry {
  path: string;
  /** 页面导航栏标题，没有配置时为空字符串 */
  title: string;
  /** 是否 tabBar 页面 */
  tab: boolean;
}

export interface PageGroup {
  name: string;
  kind: 'main' | 'subpackage' | 'plugin';
  pages: PageEntry[];
}

const PLUGIN_PREFIX = '__plugin__/';
const PLUGIN_GROUP = '插件';

/** 按主包、各分包、插件分组；组内保持 app 配置里的顺序 */
export function buildPageIndex(info: AppInfo): PageGroup[] {
  if (!info.pages?.length) return [];

  const wxConfig = info.wxConfig || {};
  const subPackages: Array<{ root: string }> = wxConfig.subPackages || wxConfig.subpackages || [];
  const tabPaths = new Set<string>((wxConfig.tabBar?.list || []).map((item: any) => stripHtml(item.pagePath)));
  const globalTitle: string = wxConfig.global?.window?.navigationBarTitleText || '';

  const main: PageGroup = { name: '主包', kind: 'main', pages: [] };
  const subGroups = subPackages.map(sub => ({ name: sub.root, kind: 'subpackage' as const, pages: [] as PageEntry[] }));
  const plugin: PageGroup = { name: PLUGIN_GROUP, kind: 'plugin', pages: [] };

  for (const path of info.pages) {
    const entry: PageEntry = {
      path,
      title: wxConfig.page?.[path + '.html']?.window?.navigationBarTitleText || globalTitle,
      tab: tabPaths.has(path)
    };
    const group = path.startsWith(PLUGIN_PREFIX)
      ? plugin
      : subGroups.find(sub => path.startsWith(sub.name + '/')) ?? main;
    group.pages.push(entry);
  }

  return [main, ...subGroups, plugin].filter(group => group.pages.length > 0);
}

/** 同时匹配页面路径和标题；keyword 为空时返回原分组 */
export function filterGroups(groups: PageGroup[], keyword: string): PageGroup[] {
  const term = keyword.trim().toLowerCase();
  if (!term) return groups;
  return groups
    .map(group => ({
      ...group,
      pages: group.pages.filter(page => page.path.toLowerCase().includes(term) || page.title.toLowerCase().includes(term))
    }))
    .filter(group => group.pages.length > 0);
}

/** 搜索框里输入 `pages/a?a=1` 时，只用问号前的部分过滤 */
export function searchTerm(input: string): string {
  return input.split('?')[0].trim().toLowerCase();
}

/** `id=1&from=share` 或 `?id=1&from=share` 都接受 */
export function parseQuery(input: string): Record<string, string> {
  const raw = String(input || '').trim().replace(/^\?/, '');
  if (!raw) return {};
  return Object.fromEntries(new URLSearchParams(raw));
}

export function joinUrl(path: string, query: Record<string, string>): string {
  const search = new URLSearchParams(query).toString();
  return search ? `${path}?${search}` : path;
}

/** 路径的归一规则与 Host.resolveUrl 一致（去前导 / 和 .html）；参数按第一个 ? 之后完整保留 */
export function parseRoute(route: string): { path: string; query: Record<string, string> } {
  const text = String(route || '');
  const at = text.indexOf('?');
  const rawPath = at === -1 ? text : text.slice(0, at);
  return { path: stripHtml(rawPath.replace(/^\/+/, '')), query: parseQuery(at === -1 ? '' : text.slice(at + 1)) };
}

function stripHtml(path: string): string {
  return String(path || '').replace(/\.html$/, '');
}