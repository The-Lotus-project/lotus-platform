"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  timeAgo,
  type Conversation,
  type NotificationItem,
  type SearchResults,
} from "@/lib/lotus";
import CreateGate, { type CreateChoice } from "@/components/creator/CreateGate";
import CreateMenu from "@/components/creator/CreateMenu";
import { BellIcon, ChatIcon, MenuIcon, PlusIcon, SearchIcon } from "./AppIcons";
import Avatar from "./Avatar";
import { SECTION_TABS, isTabActive } from "./nav";
import { useT } from "./Preferences";
import { useSession } from "./SessionProvider";
import styles from "./shell.module.css";

type Panel = "search" | "notifications" | "messages" | null;

/**
 * Full-width header from the Newsfeed / Profile designs:
 * LOTUS logo, the Feeds / Communities / Reels / Marketplace tabs, search, +, notifications and Messenger.
 */
export default function TopBar({ onMenu }: { onMenu: () => void }) {
  const { api, bumpPosts, counts, refreshCounts } = useSession();
  const router = useRouter();
  const pathname = usePathname();
  const t = useT();
  const [panel, setPanel] = useState<Panel>(null);
  const [creating, setCreating] = useState<CreateChoice | null>(null);
  const [notes, setNotes] = useState<NotificationItem[] | null>(null);
  const [notesError, setNotesError] = useState<string | null>(null);
  const [convs, setConvs] = useState<Conversation[] | null>(null);
  const [convsError, setConvsError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResults | null>(null);
  const [searching, setSearching] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);

  useEffect(() => setPanel(null), [pathname]);

  // Close panels on outside click or Esc.
  useEffect(() => {
    if (!panel) return;
    const onDown = (e: MouseEvent) =>
      !wrap.current?.contains(e.target as Node) && setPanel(null);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setPanel(null);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [panel]);

  // Debounced search.
  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setResults(null);
      setSearching(false);
      return;
    }
    setSearching(true);
    const t = setTimeout(() => {
      api
        .search(q)
        .then(setResults)
        .catch(() => setResults({ people: [], posts: [] }))
        .finally(() => setSearching(false));
    }, 250);
    return () => clearTimeout(t);
  }, [api, query]);

  const openNotifications = async () => {
    setNotes(null);
    setNotesError(null);
    try {
      setNotes(await api.listNotifications());
      if (counts.notifications) {
        await api.markNotificationsRead();
        refreshCounts();
      }
    } catch (e) {
      setNotesError(
        e instanceof Error ? e.message : "Could not load notifications.",
      );
    }
  };

  const openMessages = async () => {
    setConvs(null);
    setConvsError(null);
    try {
      setConvs((await api.listConversations()).slice(0, 6));
    } catch (e) {
      setConvsError(
        e instanceof Error ? e.message : "Could not load conversations.",
      );
    }
  };

  const toggle = (p: Exclude<Panel, null>) => {
    const opening = panel !== p;
    setPanel(opening ? p : null);
    if (!opening) return;
    if (p === "notifications") openNotifications();
    if (p === "messages") openMessages();
  };

  const submitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const first = results?.people[0];
    if (first) router.push(`/profile/${first.username}`);
    else if (results?.posts[0])
      router.push(`/feed?post=${results.posts[0].id}`);
  };

  return (
    <>
      <header className={styles.header}>
        <div className={styles.headerInner} ref={wrap}>
          <button
            type="button"
            className={`${styles.iconBtn} ${styles.menuBtn}`}
            onClick={onMenu}
            aria-label={t("Open menu")}
          >
            <MenuIcon />
          </button>
          <Link href="/feed" className={styles.logo} aria-label="LOTUS home">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/brand/lotus-wordmark.png"
              alt="LOTUS"
              className={styles.logoWordmark}
              width={800}
              height={173}
            />
          </Link>

          <div className={styles.headBar}>
            <nav className={styles.sectionTabs} aria-label={t("Sections")}>
              {SECTION_TABS.map(({ label, href, Icon }) => {
                const on = isTabActive(href, pathname);
                return (
                  <Link
                    key={href}
                    href={href}
                    className={`${styles.sectionTab} ${on ? styles.sectionTabOn : ""}`}
                    aria-current={on ? "page" : undefined}
                    aria-label={t(label)}
                    title={t(label)}
                  >
                    <Icon />
                  </Link>
                );
              })}
            </nav>

            <div className={styles.topActions}>
              <form
                role="search"
                className={`${styles.searchPill} ${panel === "search" ? styles.searchPillOpen : ""}`}
                onSubmit={submitSearch}
              >
                <input
                  className={styles.searchField}
                  placeholder={t("Search")}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onFocus={() => setPanel("search")}
                  aria-label={t("Search people and posts")}
                  aria-expanded={panel === "search" && Boolean(query.trim())}
                  aria-controls="lotus-search-results"
                />
                <button
                  type="submit"
                  className={styles.searchBtn}
                  aria-label={t("Search")}
                >
                  <SearchIcon />
                </button>
              </form>
              <button
                type="button"
                className={`${styles.iconBtn} ${styles.searchToggle}`}
                onClick={() => toggle("search")}
                aria-label={t("Search")}
                aria-expanded={panel === "search"}
              >
                <SearchIcon />
              </button>
              <CreateMenu id="lotus-create-menu" onPick={setCreating}>
                {(trigger) => (
                  <button
                    type="button"
                    className={styles.iconBtn}
                    aria-label={t("Create")}
                    {...trigger}
                    onClick={() => {
                      setPanel(null);
                      trigger.onClick();
                    }}
                  >
                    <PlusIcon />
                  </button>
                )}
              </CreateMenu>
              <button
                type="button"
                className={styles.iconBtn}
                onClick={() => toggle("notifications")}
                aria-label={`Notifications${counts.notifications ? `, ${counts.notifications} unread` : ""}`}
                aria-expanded={panel === "notifications"}
              >
                <BellIcon />
                {counts.notifications > 0 && (
                  <span className={styles.dot}>
                    {counts.notifications > 99 ? "99+" : counts.notifications}
                  </span>
                )}
              </button>
              <button
                type="button"
                className={styles.iconBtn}
                onClick={() => toggle("messages")}
                aria-label={`Messenger${counts.messages ? `, ${counts.messages} unread` : ""}`}
                aria-expanded={panel === "messages"}
              >
                <ChatIcon />
                {counts.messages > 0 && (
                  <span className={styles.dot}>
                    {counts.messages > 99 ? "99+" : counts.messages}
                  </span>
                )}
              </button>
            </div>

            {panel === "search" && (
              <div className={styles.popover} id="lotus-search-results">
                <input
                  autoFocus
                  className={`${styles.searchInput} ${styles.searchInputMobile}`}
                  placeholder={t("Search people and posts")}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  aria-label={t("Search LOTUS")}
                />
                {!query.trim() && (
                  <p className={styles.empty}>
                    {t("Type a name, @username or words from a post.")}
                  </p>
                )}
                {searching && <p className={styles.empty}>{t("Searching…")}</p>}
                {results && !searching && (
                  <div className={styles.popList}>
                    {results.people.length === 0 &&
                      results.posts.length === 0 && (
                        <p className={styles.empty}>
                          No results for “{query}”.
                        </p>
                      )}
                    {results.people.map((p) => (
                      <Link
                        key={p.id}
                        href={`/profile/${p.username}`}
                        className={styles.popRow}
                      >
                        <Avatar user={p} size={36} link={false} />
                        <span>
                          <b>{p.fullName}</b>
                          <small>@{p.username}</small>
                        </span>
                      </Link>
                    ))}
                    {results.posts.map((p) => (
                      <Link
                        key={p.id}
                        href={`/feed?post=${p.id}`}
                        className={styles.popRow}
                      >
                        <Avatar user={p.author} size={36} link={false} />
                        <span>
                          <b>{p.author.fullName}</b>
                          <small className={styles.clamp}>{p.content}</small>
                        </span>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            )}

            {panel === "notifications" && (
              <div className={styles.popover}>
                <h2 className={styles.popTitle}>{t("Notifications")}</h2>
                <div className={styles.popList}>
                  {!notes && !notesError && (
                    <p className={styles.empty}>{t("Loading…")}</p>
                  )}
                  {notesError && <p className={styles.empty}>{notesError}</p>}
                  {notes?.length === 0 && (
                    <p className={styles.empty}>{t("You’re all caught up.")}</p>
                  )}
                  {notes?.slice(0, 8).map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      className={`${styles.popRow} ${n.read ? "" : styles.unread}`}
                      onClick={() =>
                        router.push(
                          n.postId
                            ? `/feed?post=${n.postId}`
                            : n.actor
                              ? `/profile/${n.actor.username}`
                              : "/notifications",
                        )
                      }
                    >
                      {n.actor && (
                        <Avatar user={n.actor} size={36} link={false} />
                      )}
                      <span>
                        {n.actor ? <b>{n.actor.fullName}</b> : null} {n.text}
                        <small>{timeAgo(n.createdAt)}</small>
                      </span>
                    </button>
                  ))}
                </div>
                <Link href="/notifications" className={styles.popLink}>
                  {t("See all notifications")}
                </Link>
              </div>
            )}

            {panel === "messages" && (
              <div className={styles.popover}>
                <h2 className={styles.popTitle}>{t("Messenger")}</h2>
                <div className={styles.popList}>
                  {!convs && !convsError && (
                    <p className={styles.empty}>{t("Loading…")}</p>
                  )}
                  {convsError && <p className={styles.empty}>{convsError}</p>}
                  {convs?.length === 0 && (
                    <p className={styles.empty}>
                      {t(
                        "No conversations yet. Open a member’s profile and press Message.",
                      )}
                    </p>
                  )}
                  {convs?.map((c) => (
                    <Link
                      key={c.id}
                      href={`/messenger?c=${c.id}`}
                      className={`${styles.popRow} ${c.unread ? styles.unread : ""}`}
                    >
                      <Avatar user={c.other} size={36} link={false} />
                      <span>
                        <b>{c.other.fullName}</b>
                        <small className={styles.clamp}>{c.lastMessage}</small>
                      </span>
                    </Link>
                  ))}
                </div>
                <Link href="/messenger" className={styles.popLink}>
                  {t("Open Messenger")}
                </Link>
              </div>
            )}
          </div>
        </div>
      </header>
      {/* Outside the header, so the window sits above the phone's bottom bar (15 Dec). */}
      {creating && (
        <CreateGate
          initial={creating}
          onClose={() => setCreating(null)}
          onCreated={() => {
            setCreating(null);
            bumpPosts();
            router.push("/feed");
          }}
          onDone={(what) => {
            setCreating(null);
            bumpPosts();
            router.push(what === "reel" ? "/reels" : "/feed");
          }}
        />
      )}
    </>
  );
}
