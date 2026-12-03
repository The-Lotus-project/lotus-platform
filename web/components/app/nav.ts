import type { ComponentType, SVGProps } from 'react';
import { HomeIcon, ReelsIcon, StoreIcon, UsersIcon } from './AppIcons';

type Icon = ComponentType<SVGProps<SVGSVGElement>>;

/** The four section tabs in the header (and the phone bottom bar). Routes are the existing LOTUS routes. */
export const SECTION_TABS: { label: string; href: string; Icon: Icon }[] = [
  { label: 'Feeds', href: '/feed', Icon: HomeIcon },
  { label: 'Communities', href: '/groups', Icon: UsersIcon },
  { label: 'Reels', href: '/reels', Icon: ReelsIcon },
  { label: 'Marketplace', href: '/marketplace', Icon: StoreIcon },
];

export const isTabActive = (href: string, path: string) => path === href || path.startsWith(`${href}/`);
