'use client';

import { Fragment, useState, useEffect, useRef, type ReactNode } from 'react';
import { useChat } from '@ai-sdk/react';
import { DefaultChatTransport, type UIMessage } from 'ai';
import { ArrowUp, Check, ChevronDown, Square, RotateCcw, FlaskConical, Activity, Layers, Newspaper, TriangleAlert, Users, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { cn } from '@/lib/utils';
import { dashboardRoute } from '@/lib/constants';
import { HEME_CANCERS, isHemeSlug } from '@/lib/heme-cancers';
import { agentFeedbackApi, type FeedbackRating } from '@/lib/api';
import { DASHBOARD_CANCER_TYPES, slugToCategory } from '@/lib/dashboard-constants';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { UserBubble } from './UserBubble';
import { AssistantTurn, type TurnPart, type TurnTextPart } from './AssistantTurn';

const COLD_START_DELAY_MS = 5000;
/** How close to the bottom still counts as "following the stream". */
const BOTTOM_THRESHOLD_PX = 80;
/** Roughly six lines, after which the composer scrolls instead of growing. */
const MAX_COMPOSER_HEIGHT_PX = 160;

export interface ChatPanelProps {
  /** Dashboard category slug. Every tool query is restricted to it server-side. */
  cancerType: string;
  /**
   * The conversation to write to. Owned by the page so the history drawer and
   * the panel agree on which chat is open; the server upserts a single row on
   * it rather than inserting one per turn.
   */
  sessionId: string;
  /** Transcript of a reopened conversation. Empty for a new one. */
  initialMessages?: UIMessage[];
  /** Fires when a turn finishes, so a new chat appears in the history list. */
  onTurnFinished?: () => void;
  /**
   * The page's title block. It renders inside the thread's scroller rather
   * than above it, so it scrolls away with the conversation the way every
   * other dashboard page's header does - a title pinned over a thread holds
   * its height on every turn to say the same two words.
   */
  header?: ReactNode;
  /**
   * Context the user picked elsewhere, such as readouts ticked on the
   * Outcome Intelligence Hub. It goes in front of a question whenever it differs from
   * what the last question carried, so it stays visible in the transcript and
   * follow-ups about the same selection don't repeat it.
   */
  contextPrefix?: string;
  /** Replaces the default starter questions, for a panel opened with context. */
  suggestions?: Suggestion[];
}

export interface Suggestion {
  label: string;
  icon: LucideIcon;
  question: string;
}

export function ChatPanel({
  cancerType,
  sessionId,
  initialMessages,
  onTurnFinished,
  header,
  contextPrefix,
  suggestions,
}: ChatPanelProps) {
  // `id` and `messages` seed the chat on mount only, so the page remounts this
  // component (keyed on sessionId) when another conversation is opened.
  const { messages, sendMessage, status, error, stop, regenerate } = useChat({
    id: sessionId,
    messages: initialMessages,
    transport: new DefaultChatTransport({
      api: '/api/agent/chat',
      body: { cancerType, sessionId },
    }),
    onFinish: () => onTurnFinished?.(),
  });

  const [input, setInput] = useState('');
  const lastPrefix = useRef<string | undefined>(undefined);
  // Ratings this user has already given, by assistant message id. Seeded from
  // the database so a reopened conversation shows the thumbs it was given.
  const [ratings, setRatings] = useState<Record<string, FeedbackRating>>({});
  const scrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  // Follow the stream only while the reader is already at the bottom. Without
  // this, every token re-pins the view and scrolling up mid-answer is impossible.
  const pinnedToBottom = useRef(true);

  // Cold-start hint: track elapsed-since-request-start in state so render is pure.
  // setElapsed only fires inside callbacks (setInterval, cleanup), never in the
  // synchronous effect body — required by react-hooks/purity + set-state-in-effect.
  const [elapsed, setElapsed] = useState(0);
  const isBusy = status === 'submitted' || status === 'streaming';

  useEffect(() => {
    if (!isBusy) return;
    const start = Date.now();
    const id = setInterval(() => setElapsed(Date.now() - start), 500);
    return () => {
      clearInterval(id);
      setElapsed(0);
    };
  }, [isBusy]);

  const lastMsg = messages[messages.length - 1];
  const hasAssistantText =
    lastMsg?.role === 'assistant' &&
    lastMsg.parts.some((p) => p.type === 'text' && (p as TurnTextPart).text.length > 0);
  const showColdStartHint = isBusy && !hasAssistantText && elapsed > COLD_START_DELAY_MS;

  useEffect(() => {
    if (!initialMessages?.length) return;
    let cancelled = false;
    agentFeedbackApi.listForSession(sessionId).then((saved) => {
      if (!cancelled) setRatings(saved);
    });
    return () => {
      cancelled = true;
    };
  }, [sessionId, initialMessages?.length]);

  const rate = (messageId: string, rating: FeedbackRating) => {
    const withdrawing = ratings[messageId] === rating;
    // Optimistic: a thumb that lags behind the click reads as a dropped one.
    setRatings((prev) => {
      const next = { ...prev };
      if (withdrawing) delete next[messageId];
      else next[messageId] = rating;
      return next;
    });
    if (withdrawing) agentFeedbackApi.clear(messageId);
    else agentFeedbackApi.rate(sessionId, messageId, rating);
  };

  useEffect(() => {
    if (!pinnedToBottom.current) return;
    // Instant, not smooth: a smooth scroll restarted on every token never
    // settles, and while it animates the container swallows wheel input.
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [messages]);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    pinnedToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < BOTTOM_THRESHOLD_PX;
  };

  const resizeComposer = (el: HTMLTextAreaElement) => {
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, MAX_COMPOSER_HEIGHT_PX)}px`;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!send(input)) return;
    setInput('');
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
  };

  const send = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || isBusy) return false;
    pinnedToBottom.current = true;
    const prefix = contextPrefix && contextPrefix !== lastPrefix.current ? contextPrefix : null;
    lastPrefix.current = contextPrefix;
    sendMessage({ text: prefix ? `${prefix}\n\n${trimmed}` : trimmed });
    return true;
  };

  // Before the first question the thread and the composer sit together in the
  // middle of the page, the way every other chat product opens; once there is a
  // transcript the thread takes the height and the composer pins to the bottom.
  // The empty form's bottom padding lifts the pair above true centre, where the
  // eye lands first.
  const isEmpty = messages.length === 0;

  return (
    <div className="flex h-full flex-col bg-(--brand-bg)">
      {/* An empty chat has nothing to scroll, so the header sits at the top
          on its own and the auto margins below centre the prompt and the
          composer together in what is left - where they were before. */}
      {isEmpty ? (
        <div className="shrink-0 px-4 pt-6 sm:px-8">
          <div className="mx-auto w-full max-w-[1080px]">{header}</div>
        </div>
      ) : null}
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className={cn(
          'flex flex-col overflow-y-auto px-4 pb-6 sm:px-8',
          isEmpty ? 'mt-auto shrink-0' : 'flex-1'
        )}
      >
        <div className="mx-auto flex w-full max-w-[1080px] flex-col gap-6">
          {isEmpty ? null : header}
          {isEmpty ? (
            <h2 className="text-center text-2xl font-medium text-balance text-(--brand-text)">
              What do you want to know?
            </h2>
          ) : (
            messages.map((message, index) => {
              if (message.role === 'user') {
                const text = (message.parts as TurnPart[])
                  .filter((p): p is TurnTextPart => p.type === 'text')
                  .map((p) => p.text)
                  .join('');
                return <UserBubble key={message.id} text={text} />;
              }
              return (
                <AssistantTurn
                  key={message.id}
                  parts={message.parts as TurnPart[]}
                  cancerType={cancerType}
                  isStreaming={isBusy && index === messages.length - 1}
                  rating={ratings[message.id]}
                  onRate={(rating) => rate(message.id, rating)}
                  onAsk={!isBusy && index === messages.length - 1 ? send : undefined}
                />
              );
            })
          )}

          {/* A turn that has not started streaming yet has no message to hang the rail off. */}
          {isBusy && lastMsg?.role === 'user' ? (
            <AssistantTurn parts={[]} cancerType={cancerType} isStreaming />
          ) : null}

          {showColdStartHint && (
            <p className="max-w-[62ch] pl-[26px] text-[12px] text-(--brand-text-muted)">
              Waking the server (free tier sleeps after idle). First request after a long pause can
              take up to a minute.
            </p>
          )}

          {error && (
            <div className="max-w-[60ch] border-l-2 border-red-700 bg-red-50 px-4 py-3 text-[13px] text-red-700">
              {error.message || 'Something went wrong. Please try again.'}
              <button
                type="button"
                onClick={() => regenerate()}
                className={cn(
                  'mt-2 flex items-center gap-1.5 rounded-[3px] border border-red-200 bg-white',
                  'px-2 py-1 font-mono text-[10px] tracking-[0.06em] hover:bg-red-50'
                )}
              >
                <RotateCcw className="h-3 w-3" />
                Retry
              </button>
            </div>
          )}
        </div>
      </div>

      <form
        onSubmit={handleSubmit}
        className={cn('px-4 py-3 sm:px-8', isEmpty && 'mb-auto pb-[24vh]')}
      >
        {/* Empty, the composer narrows to the answer prose's 780px measure; once
            there is a transcript it spans the thread's width. */}
        <div className={cn('mx-auto', isEmpty ? 'max-w-[780px]' : 'max-w-[1080px]')}>
          {/* The box is the bordered control; the textarea inside it is bare,
              so the controls row below reads as part of the same field. The
              question gets the full width and the cancer type and send button
              sit under it, so a long cancer name never squeezes the text. */}
          <div
            className={cn(
              'flex flex-col rounded-[24px] border border-(--brand-border) bg-(--brand-surface)',
              'pt-1.5 pr-1.5 pb-1.5 pl-5',
              'focus-within:border-(--brand-primary) focus-within:ring-3 focus-within:ring-(--brand-primary)/12'
            )}
          >
            <textarea
              ref={textareaRef}
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                resizeComposer(e.target);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSubmit(e as unknown as React.FormEvent);
                }
              }}
              placeholder="Ask about a trial, drug, or target…"
              rows={1}
              className={cn(
                'w-full resize-none border-0 bg-transparent py-2 pr-3.5 text-sm',
                'text-(--brand-text) placeholder:text-(--brand-text-muted) focus:outline-none'
              )}
            />
            <div className="flex items-center justify-end gap-1">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    className={cn(
                      'inline-flex h-8 min-w-0 items-center gap-1 rounded-full px-2.5',
                      'text-[13px] text-(--brand-text-muted) transition hover:bg-(--brand-text)/5 hover:text-(--brand-text)',
                      'active:scale-[0.97] active:duration-100',
                      'data-[state=open]:bg-(--brand-text)/5 data-[state=open]:text-(--brand-text)',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--brand-primary)'
                    )}
                    aria-label={`Cancer type: ${slugToCategory(cancerType)}`}
                  >
                    <span className="truncate">{slugToCategory(cancerType)}</span>
                    <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden />
                  </button>
                </DropdownMenuTrigger>
                {/* Capped at the room Radix measures, so the long list scrolls inside the viewport and fits a phone's width. */}
                <DropdownMenuContent
                  align="end"
                  collisionPadding={8}
                  className="max-h-(--radix-dropdown-menu-content-available-height) w-[26rem] max-w-(--radix-dropdown-menu-content-available-width) overflow-y-auto"
                >
                  <CancerMenuItems current={cancerType} />
                </DropdownMenuContent>
              </DropdownMenu>
              {isBusy ? (
                <button
                  type="button"
                  onClick={stop}
                  className={cn(
                    'inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full',
                    'bg-(--brand-primary) text-white transition hover:bg-(--brand-primary-hover)'
                  )}
                  aria-label="Stop generating"
                >
                  <Square className="h-3.5 w-3.5 fill-current" />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!input.trim()}
                  className={cn(
                    'inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full',
                    'bg-(--brand-primary) text-white transition hover:bg-(--brand-primary-hover)',
                    'disabled:cursor-not-allowed disabled:opacity-50'
                  )}
                  aria-label="Send"
                >
                  <ArrowUp className="h-4.5 w-4.5" strokeWidth={2.25} />
                </button>
              )}
            </div>
          </div>
          {isEmpty && (
            <Suggestions
              examples={suggestions ?? suggestionsFor(cancerType)}
              onPick={(q) => {
                setInput(q);
                textareaRef.current?.focus();
              }}
            />
          )}
        </div>
      </form>
    </div>
  );
}

// One per table the agent can reach - registry, outcomes, landscape, news -
// so the four together show what it holds rather than seeding one query. None
// of them names a drug, a biomarker or an NCT number: the same chips are
// shown on every cancer-type dashboard, and the agent is scoped to that type,
// so anything specific would be a question it cannot answer half the time.
const DEFAULT_SUGGESTIONS: Suggestion[] = [
  {
    label: 'Recruiting phase 3',
    icon: FlaskConical,
    question: 'Which phase 3 trials are currently recruiting?',
  },
  {
    label: 'Survival reported',
    icon: Activity,
    question: 'Which treatments have reported a median overall survival?',
  },
  {
    label: 'First-line treatments',
    icon: Layers,
    question: 'What treatment modalities show up most in first-line trials?',
  },
  {
    label: 'Latest news',
    icon: Newspaper,
    question: 'What is the most recent news coverage we have?',
  },
];

// Heme abstracts are ASH 2025 arms: every question asks for what arms report,
// nothing a small cancer (CMML, APL, MZL: 4-7 abstracts) may lack.
const HEME_SUGGESTIONS: Suggestion[] = [
  { label: 'CR rates', icon: FlaskConical, question: 'Compare CR rates across the reported arms' },
  { label: 'PFS or OS reported', icon: Activity, question: 'Which trials reported median PFS or OS?' },
  { label: 'Grade 3+ adverse events', icon: TriangleAlert, question: 'What grade ≥3 adverse events were reported?' },
  { label: 'Largest trial', icon: Users, question: 'What did the largest trial report?' },
];

export function suggestionsFor(slug: string): Suggestion[] {
  return isHemeSlug(slug) ? HEME_SUGGESTIONS : DEFAULT_SUGGESTIONS;
}

const itemClass = (selected: boolean) => cn('cursor-pointer gap-3', selected && 'font-medium text-(--brand-text)');

function CancerItem({ slug, label, current }: { slug: string; label: string; current: string }) {
  const ref = useRef<HTMLAnchorElement>(null);
  const isCurrent = slug === current;
  // Items mount as the menu opens. A heme cancer sits below the skin list, so the checked
  // one scrolls into view, a frame later once Radix has capped the menu's height. Opened
  // from the keyboard, Radix has focused the first item; arrows start from the checked one.
  useEffect(() => {
    if (!isCurrent) return;
    const frame = requestAnimationFrame(() => {
      ref.current?.scrollIntoView({ block: 'center' });
      if (document.activeElement?.getAttribute('role') === 'menuitem') ref.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [isCurrent]);

  return (
    <DropdownMenuItem asChild className={itemClass(slug === current)}>
      <Link
        href={dashboardRoute(slug, 'agent')}
        aria-current={slug === current ? 'page' : undefined}
        ref={ref}
      >
        <span className="flex-1">{label}</span>
        {slug === current && <Check className="h-4 w-4 shrink-0 text-(--brand-primary)" aria-label="Selected" />}
      </Link>
    </DropdownMenuItem>
  );
}

/** Every cancer's agent page; picking one navigates there. */
export function CancerMenuItems({ current }: { current: string }) {
  return (
    <>
      <DropdownMenuLabel>Skin Cancer &amp; Melanoma</DropdownMenuLabel>
      {DASHBOARD_CANCER_TYPES.map(({ value, label }, i) => (
        <Fragment key={value}>
          {/* Melanomas first, then the other skin cancers. */}
          {i > 0 && DASHBOARD_CANCER_TYPES[i - 1].value.includes('melanoma') && !value.includes('melanoma') && (
            <DropdownMenuSeparator />
          )}
          <CancerItem slug={value} label={label} current={current} />
        </Fragment>
      ))}
      <DropdownMenuSeparator />
      <DropdownMenuLabel>Hematology</DropdownMenuLabel>
      {HEME_CANCERS.map(({ slug, label }) => (
        <CancerItem key={slug} slug={slug} label={label} current={current} />
      ))}
    </>
  );
}

function Suggestions({ examples = DEFAULT_SUGGESTIONS, onPick }: { examples?: Suggestion[]; onPick: (q: string) => void }) {
  return (
    <div className="mt-3 flex flex-wrap justify-center gap-2">
      {examples.map(({ label, icon: Icon, question }) => (
        <button
          key={question}
          type="button"
          onClick={() => onPick(question)}
          className={cn(
            'flex items-center gap-1.5 rounded-full border border-(--brand-border)',
            'px-3 py-1.5 text-[13px] text-(--brand-text-muted) transition',
            'hover:border-(--brand-primary) hover:bg-(--brand-text)/5 hover:text-(--brand-primary)',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--brand-primary)'
          )}
        >
          <Icon className="h-3.5 w-3.5 text-(--brand-accent)" aria-hidden />
          {label}
        </button>
      ))}
    </div>
  );
}
