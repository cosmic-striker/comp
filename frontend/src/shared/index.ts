// @exoquest/shared — Barrel Exports
// All frontends (main, competition, admin) import from here

// ── Lib ──────────────────────────────────────────────────────────────────────
export { default as apiClient, API_BASE_URL, getApiUrl } from './lib/apiClient';
export { cn } from './lib/cn';
export { isSafeUrl } from './lib/safeUrl';
export { COUNTRY_CODES, COUNTRY_OPTIONS, getCountryByCode } from './lib/countries';
export { useFeatures } from './lib/useFeatures';
export type { FeatureToggles } from './lib/useFeatures';

// ── Auth Module ───────────────────────────────────────────────────────────────
export { useAuthStore } from './modules/auth/authStore';
export type { AuthUser } from './modules/auth/authStore';
export { useAuthSync } from './modules/auth/useAuthSync';
export { computePasswordScore, getStrengthLevel } from './modules/auth/utils/passwordScore';
export { EyeToggleButton } from './modules/auth/components/EyeToggleButton';
export { PasswordStrengthBar } from './modules/auth/components/PasswordStrengthBar';

// ── Notifications Module ──────────────────────────────────────────────────────
export { useNotificationStore } from './modules/notifications/notificationStore';
export { NotificationPanel } from './modules/notifications/NotificationPanel';
export { NotificationItem } from './modules/notifications/NotificationItem';
export { useNotificationSocket } from './modules/notifications/useNotificationSocket';

// ── Teams Module ──────────────────────────────────────────────────────────────
export { useUserTeam } from './modules/teams/useUserTeam';

// ── Competitions Module ───────────────────────────────────────────────────────
export { useCompetitionSocket } from './modules/competitions/useCompetitionSocket';

// ── Auth Components ───────────────────────────────────────────────────────────
export { AuthGuard } from './components/auth/AuthGuard';

// ── UI Components ─────────────────────────────────────────────────────────────
export { ActivityHeatmap } from './components/ui/ActivityHeatmap';
export { Badge } from './components/ui/Badge';
export { Button } from './components/ui/Button';
export { Card } from './components/ui/Card';
export { ConfirmModal } from './components/ui/ConfirmModal';
export { Divider } from './components/ui/Divider';
export { ErrorBoundary } from './components/ui/ErrorBoundary';
export { FeatureDisabled } from './components/ui/FeatureDisabled';
export { Input } from './components/ui/Input';
export { KeyboardShortcuts } from './components/ui/KeyboardShortcuts';
export { Loader } from './components/ui/Loader';
export { MarkdownEditor } from './components/ui/MarkdownEditor';
export { MarkdownView } from './components/ui/MarkdownView';
export { SectionTitle } from './components/ui/SectionTitle';
export { Skeleton } from './components/ui/Skeleton';
export { ToasterProvider } from './components/ui/ToasterProvider';

// ── Layout Components ─────────────────────────────────────────────────────────
export { Container } from './components/layout/Container';
export { Footer } from './components/layout/Footer';
export { Navbar } from './components/layout/Navbar';
export { PageWrapper } from './components/layout/PageWrapper';

// ── Common Components ─────────────────────────────────────────────────────────
export { Logo } from './components/common/Logo';

// ── Effects Components ────────────────────────────────────────────────────────
export { default as CountUp } from './components/effects/CountUp';
export { GridBackground } from './components/effects/GridBackground';
export { NoiseOverlay } from './components/effects/NoiseOverlay';
export { Scanline } from './components/effects/Scanline';

// ── Competition Components ────────────────────────────────────────────────────
export { ChallengeGrid } from './components/competitions/public/ChallengeGrid';
export { ChallengeModal } from './components/competitions/public/ChallengeModal';
export { CompetitionAnnouncements } from './components/competitions/public/CompetitionAnnouncements';
export { CompetitionHero } from './components/competitions/public/CompetitionHero';
export { CompetitionNav } from './components/competitions/public/CompetitionNav';
export { CountdownTimer } from './components/competitions/public/CountdownTimer';
export { ScoreboardTable } from './components/competitions/public/ScoreboardTable';
export { RegisterCompetitionModal } from './components/competitions/RegisterCompetitionModal';
export type { CompetitionDetail, ScoreboardEntry } from './components/competitions/types';

// ── Teams Components ──────────────────────────────────────────────────────────
export { CreateTeamModal } from './components/teams/CreateTeamModal';
export { JoinTeamModal } from './components/teams/JoinTeamModal';

// ── Level Components ──────────────────────────────────────────────────────────
export { LevelUpOverlay } from './components/level/LevelUpOverlay';

// ── Notepad Components ────────────────────────────────────────────────────────
export { GlobalNotepad } from './components/notepad/GlobalNotepad';

// ── Terminal Components ───────────────────────────────────────────────────────
export { TerminalShell } from './components/terminal/TerminalShell';

// ── Constants ─────────────────────────────────────────────────────────────────
export { QUOTES } from './constants/quotes';

// ── Bklit UI Chart Components ────────────────────────────────────────────────
export { PieChart } from './components/ui/bklit/charts/pie-chart';
export { PieSlice } from './components/ui/bklit/charts/pie-slice';
export { PieCenter } from './components/ui/bklit/charts/pie-center';
