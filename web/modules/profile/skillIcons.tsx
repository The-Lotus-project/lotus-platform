import type { ComponentType, SVGProps } from 'react';
import type { SkillIcon } from '@/lib/lotus';
import { BrushIcon, ChartIcon, ChatIcon, DotsIcon, GearIcon, LaptopIcon, TeamIcon, UsersIcon } from '@/components/app/AppIcons';

export const SKILL_ICONS: Record<SkillIcon, ComponentType<SVGProps<SVGSVGElement>>> = {
  computer: LaptopIcon,
  communication: ChatIcon,
  leadership: UsersIcon,
  teamwork: TeamIcon,
  problem: GearIcon,
  design: BrushIcon,
  data: ChartIcon,
  other: DotsIcon,
};

export const SKILL_ICON_LABELS: Record<SkillIcon, string> = {
  computer: 'Computer',
  communication: 'Communication',
  leadership: 'Leadership',
  teamwork: 'Teamwork',
  problem: 'Problem solving',
  design: 'Design',
  data: 'Data',
  other: 'Other',
};
