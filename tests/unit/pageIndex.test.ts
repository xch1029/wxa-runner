import { describe, expect, it } from 'vitest';
import type { AppInfo } from '../../packages/core/src/runtime/types';
import {
  buildPageIndex,
  filterGroups,
  joinUrl,
  parseQuery,
  parseRoute,
  searchTerm
} from '../../packages/core/src/runtime/host/pageIndex';

function appInfo(overrides: Partial<AppInfo> & { wxConfig?: Record<string, any> } = {}): AppInfo {
  return {
    version: 1,
    appid: 'wx-test',
    baseLibVersion: '3.7.0',
    wxConfig: {},
    pages: [],
    device: {
      model: 'iPhone X',
      screenWidth: 375,
      screenHeight: 812,
      pixelRatio: 3,
      statusBarHeight: 44,
      safeAreaBottom: 34,
      system: 'iOS 16',
      platform: 'devtools'
    },
    ...overrides
  };
}

describe('页面索引', () => {
  const info = appInfo({
    pages: ['pages/index/index', 'pages/detail/detail', 'pkg-a/list/list', 'pkg-b/item/item', '__plugin__/wx123/page/page'],
    wxConfig: {
      pages: ['pages/index/index', 'pages/detail/detail'],
      subPackages: [{ root: 'pkg-a' }, { root: 'pkg-b' }],
      tabBar: { list: [{ pagePath: 'pages/index/index.html', text: '首页' }] },
      global: { window: { navigationBarTitleText: '全局标题' } },
      page: { 'pages/detail/detail.html': { window: { navigationBarTitleText: '详情页' } } }
    }
  });

  it('按主包、分包、插件分组，组内保持原顺序且不出现空分组', () => {
    const groups = buildPageIndex(info);
    expect(groups.map(group => [group.kind, group.name, group.pages.map(page => page.path)])).toEqual([
      ['main', '主包', ['pages/index/index', 'pages/detail/detail']],
      ['subpackage', 'pkg-a', ['pkg-a/list/list']],
      ['subpackage', 'pkg-b', ['pkg-b/item/item']],
      ['plugin', '插件', ['__plugin__/wx123/page/page']]
    ]);
  });

  it('标题取页面配置，缺省时回落到全局窗口配置；tab 标记去掉了 .html', () => {
    const [main] = buildPageIndex(info);
    expect(main.pages[0]).toMatchObject({ title: '全局标题', tab: true });
    expect(main.pages[1]).toMatchObject({ title: '详情页', tab: false });
  });

  it('兼容 subpackages 别名，没有页面时返回空数组', () => {
    const alias = appInfo({
      pages: ['pkg/list/list'],
      wxConfig: { pages: [], subpackages: [{ root: 'pkg' }], page: {} }
    });
    expect(buildPageIndex(alias)[0]).toMatchObject({ kind: 'subpackage', name: 'pkg' });
    expect(buildPageIndex(appInfo())).toEqual([]);
  });
});

describe('搜索与参数', () => {
  const groups = buildPageIndex(appInfo({
    pages: ['pages/index/index', 'pages/detail/detail'],
    wxConfig: {
      pages: ['pages/index/index', 'pages/detail/detail'],
      global: { window: { navigationBarTitleText: '首页标题' } },
      page: { 'pages/detail/detail.html': { window: { navigationBarTitleText: 'Order Detail' } } }
    }
  }));

  it('同时按路径和标题过滤，忽略大小写，空关键词原样返回', () => {
    expect(filterGroups(groups, 'DETAIL')[0].pages.map(page => page.path)).toEqual(['pages/detail/detail']);
    expect(filterGroups(groups, '首页')[0].pages.map(page => page.path)).toEqual(['pages/index/index']);
    expect(filterGroups(groups, '  ')).toBe(groups);
    expect(filterGroups(groups, 'missing')).toEqual([]);
  });

  it('搜索框里带了 ? 时只按路径过滤', () => {
    expect(searchTerm(' Pages/Detail/Detail?id=1 ')).toBe('pages/detail/detail');
    expect(searchTerm('pages/detail/detail')).toBe('pages/detail/detail');
  });

  it('解析启动参数：前导 ?、重复 key 后者覆盖、+ 变空格、空串为空对象', () => {
    expect(parseQuery('?id=1&id=2&name=a+b')).toEqual({ id: '2', name: 'a b' });
    expect(parseQuery('from=share')).toEqual({ from: 'share' });
    expect(parseQuery('')).toEqual({});
    expect(parseQuery('  ')).toEqual({});
  });

  it('拼接启动地址，空参数返回裸路径', () => {
    expect(joinUrl('pages/a/a', {})).toBe('pages/a/a');
    expect(joinUrl('pages/a/a', { id: '1', from: 'share' })).toBe('pages/a/a?id=1&from=share');
  });

  it('解析路由字符串，与 Host 的归一规则一致', () => {
    expect(parseRoute('/pages/a/a.html?id=1&from=share')).toEqual({ path: 'pages/a/a', query: { id: '1', from: 'share' } });
    expect(parseRoute('pages/a/a')).toEqual({ path: 'pages/a/a', query: {} });
    expect(parseRoute('pages/a/a?id=7?from=share')).toEqual({ path: 'pages/a/a', query: { id: '7?from=share' } });
  });
});