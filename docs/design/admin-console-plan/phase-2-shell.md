# Phase 2: Shell (navigation, landing routes, bell, Tasks page)

**Goal:** the new navigation frame for every screen. A role-aware sidebar on desktop, an icon rail on tablet, a bottom tab bar on phone, the notifications bell in the page header, landing routes by role, and a `/tasks` page. Pages inside the frame are unchanged until later phases.
**Depends on:** phase 1.
**Spec:** §7.1–7.4, AR-7 (bell). README §4 F12.
**PR title:** `feat(admin): role-aware sidebar, phone tab bar, landing routes, tasks page`

---

## 1. Outcome

| Width | Navigation |
|---|---|
| ≥ 1024px | `Sidebar variant="admin"` (232px), with a user block at the bottom |
| 768–1023px | Icon rail (72px). Labels in tooltips and `aria-label`s. |
| < 768px | Bottom `TabBar`: Queue · Tasks · Me (workers) or Queue · Board · Me (managers) |

- The old top header (Profile / Alerts / Logout) is gone. A `PageHeader` with search and the bell sits at the top of each page.
- After login, `/dashboard` and unknown routes go to `/queue` (workflow roles) or `/pipeline` (managers without one).
- Until phase 3, `/queue` renders the existing `DashboardPage`, so this PR is shippable on its own.

## 2. Files

| Action | Path |
|---|---|
| Rewrite | `admin-ui/src/app/layout/AppShell.tsx`, `navigation.ts` |
| Delete | `admin-ui/src/app/layout/Topbar.tsx`, `MobileNavDrawer.tsx`, `admin-ui/src/app/layout/Sidebar.tsx` (replaced by ui-kit) |
| New | `admin-ui/src/app/layout/IconRail.tsx`, `AccountBlock.tsx`, `landing.ts` |
| New | `admin-ui/src/components/shared/AdminPageHeader.tsx` (title, sub, search slot, bell, actions) |
| New | `admin-ui/src/pages/MePage.tsx`, `admin-ui/src/pages/TasksPage.tsx` |
| Edit | `admin-ui/src/App.tsx`: routes |
| Edit | `admin-ui/src/lib/rbac.ts`: `isWorkflowWorker()`, `isManager()` helpers |
| New | `admin-ui/src/features/notifications/adminNotificationCopy.ts` |

## 3. Steps

### 3.1 Navigation config (`navigation.ts`)

```ts
type NavItem = { to: string; label: string; icon: IconName; show: (roles: AppRole[]) => boolean; badge?: 'mine' | 'tasks' }
export const adminNavItems: NavItem[] = [
  { to: '/queue',       label: 'My queue',            icon: 'inbox',   show: (r) => statusesOwnedBy(r).length > 0, badge: 'mine' },
  { to: '/tasks',       label: 'My tasks',            icon: 'check',   show: () => true,                             badge: 'tasks' },
  { to: '/pipeline',    label: 'Pipeline board',      icon: 'columns', show: (r) => hasAnyRole(r, STAFF) },
  { to: '/loans',       label: 'Loans',               icon: 'wallet',  show: (r) => hasAnyRole(r, [...STAFF, 'FinanceOfficer']) },
  { to: '/reports',     label: 'Portfolio & reports', icon: 'chart',   show: (r) => hasAnyRole(r, STAFF) },
  { to: '/user-access', label: 'User access',         icon: 'users',   show: (r) => hasAnyRole(r, ['Admin', 'SuperAdmin']) },
]
export const STAFF: AppRole[] = ['SuperAdmin', 'Admin', 'ProgramManager', 'Board']
```
Add `inbox` (`fa-inbox`), `columns` (`fa-table-columns`), `chart` (`fa-chart-pie`) and `users` (`fa-users`) to `ICON_NAMES`.

Visibility matches spec §7.1. Today's `navigation.ts` gives Loans to `MANAGEMENT_ROLES` only; the spec adds FinanceOfficer. The backend lets a FinanceOfficer list loans, but **only loans on applications assigned to them** (`loans.service.ts list()`: staff see all; `ASSIGNED_ROLES` see `assigned_to_user_id = me`). So for a FinanceOfficer the Loans page shows "Loans on cases assigned to you". Add that sub line when the viewer isn't STAFF.

**Badges:**
- `mine` = the "Needs my action" count from `useCaseRows` (phase 3). Until phase 3, hide the badge.
- `tasks` = the count of `GET /api/tasks?assignedToMe=true` with `status === 'Open'`.

### 3.2 Landing (`landing.ts`)

```ts
export function landingRoute(roles: AppRole[]): '/queue' | '/pipeline' {
  return statusesOwnedBy(roles).length > 0 ? '/queue' : '/pipeline'
}
```
Board owns `Approved` and ProgramManager owns `Evaluation`, so both land on `/queue` by this rule. Admin and SuperAdmin land on `/pipeline`. That matches the spec ("managers without a workflow role" go to `/pipeline`).

`App.tsx`:
- `/dashboard` and `*` (signed in): `<Navigate to={landingRoute(roles)} replace />`.
- `/queue`: `DashboardPage` for now (phase 3 replaces it).
- `/tasks`: `TasksPage`.
- `/portfolio`: `<Navigate to="/reports?tab=portfolio" replace />`. Phase 8 merges the pages. Until then `/reports` ignores `tab`, and `/portfolio` keeps working by rendering `PortfolioPage` at a hidden route `/reports/portfolio` that the redirect targets. Pick whichever is simpler, but **no link may break**.
- `/me`: `MePage` (phone).
- Keep `/case/:id`, `/loan/:loanId` (the existing `LoanRedirect`), `/loans`, `/reports`, `/user-access`, `/profile`, `/login` and `/reset-password`.

### 3.3 `AppShell.tsx`

- Use `useMediaQuery` with `(min-width: 1024px)` and `(min-width: 768px)`.
- ≥ 1024: `<Sidebar variant="admin" items={visible} brand={<Logo/>} footer={<AccountBlock/>} />`.
- 768–1023: `<IconRail items={visible} />`. 56px square buttons, `aria-label` = label, and a tooltip on hover and focus (CSS `[data-tooltip]`). The account item is at the bottom and opens the Me sheet.
- < 768: `<TabBar items={phoneItems} />`, where `phoneItems` is Queue (`/queue`, or `/pipeline` when the user has no owned statuses), then Tasks (workers) or Board (`/pipeline`, managers with STAFF), then Me (`/me`).
- `AccountBlock`:
  - The user's name.
  - The role summary from `roleSummary(roles)`: for each role, a friendly name ("Program officer"), plus " · owns {stageLabel(s)}" for the first owned status. Examples: "Program officer · owns Screening", "Board · owns Approved", "Admin".
  - Then "Profile & sign out", a link to `/profile`. Sign out stays on the profile page and also appears in `MePage`.
- MFA, consent and every existing wrapper in `App.tsx` stay where they are. Only the layout component changes.

### 3.4 Page header and bell

`AdminPageHeader` props: `title`, `sub?`, `search?: ReactNode`, `actions?: ReactNode`.
- Layout: H1 and sub on the left; search, bell and actions on the right. Phone: the title row, then search full width.
- Bell: ui-kit `NotificationsBell` from client phase 5, fed by `useNotifications(accessToken, userId, { enabled })`. Admin's current gate is the env flag (check `admin-ui/src/lib/config/env.ts`) AND `features.inAppNotifications`.
- `adminNotificationCopy.ts` maps the staff notification types that exist today:

| `type` | Title | Body | Link |
|---|---|---|---|
| `ApplicationStatusChanged` | "{business}" if the payload carries it, else "A case you own" | "Moved to {stageLabel(status)}" + note if any | `/case/{applicationId}` |
| `TaskReminder` | "Task due" | the message | `/tasks` |
| `StaleApplicationFollowUp` | "Case needs attention" | the message | `/case/{applicationId}` when the payload has it, else `/queue` |
| other | `title` | `message` | `/queue` |

The spec's new events (team queue, client responded, reassigned, overdue) aren't produced by the backend (README F12).

### 3.5 `TasksPage` (`/tasks`)

- Data: `GET /api/tasks?assignedToMe=true` (existing `listTasks({ assignedToMe: true })`).
- Groups: Overdue (`dueDate` < today), Due today, Upcoming, No date. Completed tasks are collapsed in a `<details>` at the end.
- Row: a checkbox (complete with `completeTask(id)` and an optional note prompt), the title, the case link (business name from the applications list, matched on `applicationId`), and the due date in `DD/MM/YYYY`, in `rejected` tone when overdue.
- Header: `AdminPageHeader title="My tasks"`. Empty: "Nothing to do. Tasks you're given appear here."
- Phone: cards. The checkbox target is at least 44px.

### 3.6 `MePage` (`/me`, phone)

- The name, the role summary, and links: Profile, Loans (if visible), Portfolio & reports (if visible), User access (if visible), plus Sign out (`supabase.auth.signOut()` with the toast-on-error pattern).

### 3.7 Delete the old header

- Remove `Topbar.tsx`, `MobileNavDrawer.tsx` and the old `Sidebar.tsx`. Delete their CSS blocks from `admin-ui/src/styles/global.css` (`.topbar*`, `.sidebar*`, `.mobile-nav*`), after grepping for other users.
- Move anything the old Topbar did that isn't covered elsewhere: global search, if it exists, moves into `AdminPageHeader`; Alerts become the bell.

## 4. Edge cases

| Case | Behaviour |
|---|---|
| A user with both STAFF and a workflow role (PM) | Sees My queue **and** Pipeline board. Lands on `/queue`. |
| A FinanceOfficer only | My queue, My tasks, Loans. Lands on `/queue` (owns Contracting, Disbursed, InRepayment). |
| Admin only | My tasks, Pipeline board, Loans, Portfolio & reports, User access. Lands on `/pipeline`. |
| A deep link to `/case/:id` while signed out | Unchanged auth redirect. After login, return to the deep link (existing behaviour; check it). |
| A Client-role user signs in to admin-ui | Unchanged (whatever `RequireRole` does today) |

## 5. Tests

Add `admin-ui/scripts/test-nav.mjs`: `landingRoute` and the visible items per role set (Admin; PM; Board; IntakeClerk; FinanceOfficer; PM + IntakeClerk), and `roleSummary` strings.

Manual, as each phase 0 user at 1280, 900 and 375px:
1. The sidebar, rail and tab bar items match §4's table.
2. Landing after login matches `landingRoute`.
3. Bell items open the right page.
4. `/tasks`: complete a task and it moves to Completed.
5. `/dashboard` and `/portfolio` redirect without breaking.
6. Keyboard: Tab order is skip link, nav, then the page. The rail tooltips appear on focus.

## 6. Acceptance

- [ ] Spec §7.1 visibility table holds for every role.
- [ ] No top header bar on any page.
- [ ] Landing route per spec §7.1.
- [ ] Every old route still resolves.
- [ ] At 360px no horizontal page scroll on any existing page inside the shell. Content may still be old-styled.

## 7. Out of scope

The queue (phase 3), the board (phase 7), and merging Portfolio and Reports (phase 8).
