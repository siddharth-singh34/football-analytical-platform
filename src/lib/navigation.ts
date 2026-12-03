import {
  CalendarDays, ChartNoAxesColumnIncreasing, Database, LayoutDashboard,
  Scale, Settings2, Shield, Target, Trophy, UsersRound, Wallet,
} from 'lucide-react'

export const navigation = [
  {
    label: 'Discover',
    items: [
      { path: '/', label: 'Overview', icon: LayoutDashboard, description: 'Explore the platform and find the right place to start.' },
      { path: '/players', label: 'Players', icon: UsersRound, description: 'Explore player profiles and performance.' },
      { path: '/teams', label: 'Teams', icon: Shield, description: 'Explore team profiles and results.' },
      { path: '/matches', label: 'Matches', icon: CalendarDays, description: 'Browse fixtures and match analysis.' },
      { path: '/leagues', label: 'Premier League', icon: Trophy, description: 'Explore seasons, standings and league leaders.' },
    ],
  },
  {
    label: 'Analytics',
    items: [
      { path: '/compare', label: 'Compare', icon: Scale, description: 'Compare players and teams side by side.' },
      { path: '/rankings', label: 'Rankings', icon: ChartNoAxesColumnIncreasing, description: 'Explore rankings across performance metrics.' },
      { path: '/scouting', label: 'Scouting', icon: Target, description: 'Find and evaluate players for scouting.' },
      { path: '/valuation', label: 'Valuation', icon: Wallet, description: 'Explore next-season market value scenarios.' },
    ],
  },
  {
    label: 'Platform',
    items: [
      { path: '/data-sources', label: 'Data Sources', icon: Database, description: 'Review the sources behind the platform.' },
      { path: '/settings', label: 'Settings', icon: Settings2, description: 'Manage your workspace preferences.' },
    ],
  },
]

export const pages = navigation.flatMap(({ items }) => items)
export type PlatformPage = typeof pages[number]
