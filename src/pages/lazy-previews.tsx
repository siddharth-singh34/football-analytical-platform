import { lazy } from 'react'

export const PlayerPreview = lazy(() => import('@/pages/football-previews').then(({ PlayerPreview }) => ({ default: PlayerPreview })))
export const TeamPreview = lazy(() => import('@/pages/football-previews').then(({ TeamPreview }) => ({ default: TeamPreview })))
export const MatchPreview = lazy(() => import('@/pages/football-previews').then(({ MatchPreview }) => ({ default: MatchPreview })))
export const LeaguePreview = lazy(() => import('@/pages/football-previews').then(({ LeaguePreview }) => ({ default: LeaguePreview })))
