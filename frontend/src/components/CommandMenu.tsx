'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import Icon, { IconName } from './Icon';
import { useHotkeys } from './useHotkeys';
import { NEW_POST_EVENT } from '@/lib/events';

export const TOGGLE_NOTIFICATIONS_EVENT = 'konnect:toggle-notifications';

interface Command {
  id: string;
  label: string;
  icon: IconName;
  hint?: string;
  run: () => void;
}

const SHORTCUTS: { keys: string; label: string }[] = [
  { keys: 'Ctrl/Cmd K', label: 'Open this menu' },
  { keys: 'g then f', label: 'Go to Feed' },
  { keys: 'g then j', label: 'Go to Jobs' },
  { keys: 'g then d', label: 'Go to Discover' },
  { keys: 'g then c', label: 'Go to Crew calls' },
  { keys: 'g then t', label: 'Go to Teams' },
  { keys: 'g then k', label: 'Go to Make' },
  { keys: 'g then m', label: 'Go to Messages' },
  { keys: 'g then p', label: 'Go to my profile' },
  { keys: 'g then s', label: 'Go to Settings' },
  { keys: '/callsheet 06:30 Place', label: 'In a team channel (owner): pin a call-time card' },
  { keys: '/wrap', label: 'In a team channel (owner): close today\'s shoot day' },
  { keys: '/gear what', label: 'In a team channel: ask the team for kit' },
  { keys: 'n', label: 'Open or close notifications' },
  { keys: 'j / k', label: 'Next or previous item in the Feed' },
  { keys: 'r', label: 'React to the selected post' },
  { keys: 'h', label: 'Hide the selected item' },
  { keys: '/', label: 'Focus the search box on a page' },
  { keys: 'Esc', label: 'Close menus, drawers and forms' },
];

const GO_KEYS: Record<string, string> = {
  f: '/feed',
  j: '/jobs',
  d: '/discover',
  c: '/crewcalls',
  t: '/teams',
  k: '/make',
  m: '/chat',
  p: '/profile',
  s: '/settings',
};

export default function CommandMenu() {
  const { user, logout } = useAuth();
  const { preference, setPreference } = useTheme();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'commands' | 'help'>('commands');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const pendingGRef = useRef<number>(0);

  function openMenu(nextMode: 'commands' | 'help' = 'commands') {
    returnFocusRef.current = document.activeElement as HTMLElement | null;
    setMode(nextMode);
    setQuery('');
    setSelected(0);
    setOpen(true);
  }

  function closeMenu() {
    setOpen(false);
    returnFocusRef.current?.focus?.();
  }

  const commands: Command[] = useMemo(() => {
    const go = (path: string) => () => router.push(path);
    const nextTheme = { system: 'light', light: 'dark', dark: 'system' } as const;
    const themeCommand: Command = {
      id: 'theme',
      label: 'Theme: toggle',
      icon: 'check',
      hint: `now ${preference}`,
      run: () => setPreference(nextTheme[preference]),
    };
    if (!user) {
      return [
        { id: 'home', label: 'Go to Home', icon: 'home', run: go('/') },
        { id: 'login', label: 'Log in', icon: 'user', run: go('/auth/login') },
        { id: 'register', label: 'Create an account', icon: 'plus', run: go('/auth/register') },
        themeCommand,
        { id: 'help', label: 'Keyboard shortcuts', icon: 'keyboard', hint: '?', run: () => setMode('help') },
      ];
    }
    return [
      { id: 'feed', label: 'Go to Feed', icon: 'heart', hint: 'g f', run: go('/feed') },
      { id: 'jobs', label: 'Go to Jobs', icon: 'briefcase', hint: 'g j', run: go('/jobs') },
      { id: 'discover', label: 'Go to Discover', icon: 'pin', hint: 'g d', run: go('/discover') },
      { id: 'crewcalls', label: 'Crew calls', icon: 'calendar', hint: 'g c', run: go('/crewcalls') },
      { id: 'teams', label: 'Teams', icon: 'users', hint: 'g t', run: go('/teams') },
      { id: 'make', label: 'Make: tasks, schedule, call sheets', icon: 'calendar', hint: 'g k', run: go('/make') },
      { id: 'channels', label: 'Team channels and call-sheet cards', icon: 'chat', run: go('/make') },
      { id: 'applications', label: 'My applications', icon: 'inbox', run: go('/applications') },
      { id: 'chat', label: 'Go to Messages', icon: 'chat', hint: 'g m', run: go('/chat') },
      { id: 'profile', label: 'Go to my Profile', icon: 'user', hint: 'g p', run: go('/profile') },
      {
        id: 'notifications',
        label: 'Open notifications',
        icon: 'bell',
        hint: 'n',
        run: () => window.dispatchEvent(new Event(TOGGLE_NOTIFICATIONS_EVENT)),
      },
      {
        id: 'new-post',
        label: 'New post',
        icon: 'plus',
        run: () => {
          if (window.location.pathname === '/feed') window.dispatchEvent(new Event(NEW_POST_EVENT));
          else router.push('/feed?compose=1');
        },
      },
      { id: 'verify', label: 'Verify my identity', icon: 'user', run: go('/verify') },
      { id: 'settings', label: 'Settings and activity', icon: 'user', run: go('/settings') },
      { id: 'post', label: 'Post a job', icon: 'plus', run: go('/jobs?new=1') },
      { id: 'post-call', label: 'Post a crew call', icon: 'plus', run: go('/crewcalls/new') },
      { id: 'edit-profile', label: 'Edit profile', icon: 'user', run: go('/profile/edit') },
      themeCommand,
      { id: 'help', label: 'Keyboard shortcuts', icon: 'keyboard', hint: '?', run: () => setMode('help') },
      { id: 'logout', label: 'Log out', icon: 'logout', run: () => { logout(); router.push('/'); } },
    ];
  }, [user, router, logout, preference, setPreference]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands;
    return commands.filter((c) => c.label.toLowerCase().includes(q));
  }, [commands, query]);

  useEffect(() => {
    setSelected(0);
  }, [query]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open, mode]);

  useHotkeys((e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (open) closeMenu();
      else openMenu();
      return;
    }
    if (open) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;

    if (e.key === '?') {
      e.preventDefault();
      openMenu('help');
      return;
    }
    if (e.key === '/') {
      const field = document.querySelector<HTMLElement>('[data-search]');
      if (field) {
        e.preventDefault();
        field.focus();
      }
      return;
    }
    if (!user) return;
    if (e.key === 'n') {
      window.dispatchEvent(new Event(TOGGLE_NOTIFICATIONS_EVENT));
      return;
    }
    if (e.key === 'g') {
      pendingGRef.current = Date.now();
      return;
    }
    const target = GO_KEYS[e.key];
    if (target && Date.now() - pendingGRef.current < 1500) {
      pendingGRef.current = 0;
      router.push(target);
    }
  });

  function runCommand(cmd: Command) {
    if (cmd.id === 'help') {
      setMode('help');
      return;
    }
    setOpen(false);
    cmd.run();
  }

  function onPanelKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Escape') {
      e.preventDefault();
      closeMenu();
    } else if (e.key === 'Tab') {
      // Focus stays on the input while the menu is open.
      e.preventDefault();
      inputRef.current?.focus();
    } else if (mode === 'commands') {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelected((s) => (filtered.length ? (s + 1) % filtered.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelected((s) => (filtered.length ? (s - 1 + filtered.length) % filtered.length : 0));
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const cmd = filtered[selected];
        if (cmd) runCommand(cmd);
      }
    }
  }

  if (!open) return null;

  return (
    <div className="cmd-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) closeMenu(); }}>
      <div
        className="cmd-panel"
        role="dialog"
        aria-modal="true"
        aria-label={mode === 'help' ? 'Keyboard shortcuts' : 'Command menu'}
        onKeyDown={onPanelKeyDown}
      >
        {mode === 'commands' ? (
          <>
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Type a command, like crew calls or profile"
              aria-label="Search commands"
              role="combobox"
              aria-expanded="true"
              aria-controls="cmd-list"
              aria-activedescendant={filtered[selected] ? `cmd-${filtered[selected].id}` : undefined}
              autoComplete="off"
            />
            <ul className="cmd-list" id="cmd-list" role="listbox">
              {filtered.map((cmd, i) => (
                <li key={cmd.id} role="presentation">
                  <button
                    id={`cmd-${cmd.id}`}
                    role="option"
                    aria-selected={i === selected}
                    tabIndex={-1}
                    className="cmd-item"
                    onMouseEnter={() => setSelected(i)}
                    onClick={() => runCommand(cmd)}
                  >
                    <Icon name={cmd.icon} />
                    <span>{cmd.label}</span>
                    {cmd.hint && <span className="kbd hint">{cmd.hint}</span>}
                  </button>
                </li>
              ))}
              {filtered.length === 0 && (
                <li className="muted" style={{ padding: '16px 18px', fontSize: '14px' }}>
                  Nothing matches &ldquo;{query}&rdquo;. Try Jobs, Crew calls or Profile.
                </li>
              )}
            </ul>
          </>
        ) : (
          <>
            <input
              ref={inputRef}
              readOnly
              value="Keyboard shortcuts"
              aria-label="Keyboard shortcuts"
              style={{ fontFamily: 'var(--font-display)', fontSize: '16px' }}
            />
            <ul className="cmd-list" style={{ padding: '6px 0' }}>
              {SHORTCUTS.map((s) => (
                <li key={s.keys} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 18px', fontSize: '14px' }}>
                  <span>{s.label}</span>
                  <span className="kbd">{s.keys}</span>
                </li>
              ))}
            </ul>
          </>
        )}
        <div className="cmd-foot">
          {mode === 'commands' ? (
            <>
              <span><span className="kbd">↑↓</span> move</span>
              <span><span className="kbd">Enter</span> run</span>
              <span><span className="kbd">Esc</span> close</span>
            </>
          ) : (
            <span><span className="kbd">Esc</span> close</span>
          )}
        </div>
      </div>
    </div>
  );
}
