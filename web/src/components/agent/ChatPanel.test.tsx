import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

// Radix items need an open menu, which a server render draws outside the page tree.
vi.mock('@/components/ui/dropdown-menu', () => ({
  DropdownMenu: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  DropdownMenuTrigger: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  DropdownMenuContent: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  DropdownMenuLabel: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  DropdownMenuSeparator: () => <hr />,
  DropdownMenuItem: ({ children }: { children: React.ReactElement }) => children,
}));

import { CancerMenuItems, suggestionsFor } from './ChatPanel';

describe('suggestionsFor', () => {
  it('gives heme chats their own suggestions', () => {
    expect(suggestionsFor('cutaneous-melanoma').map((s) => s.question)).toContain('What is the most recent news coverage we have?');
    const heme = suggestionsFor('follicular-lymphoma').map((s) => s.question);
    expect(heme).toHaveLength(4);
    expect(heme.join(' ')).not.toMatch(/news|modalit/i);
  });
});

describe('CancerMenuItems', () => {
  const html = renderToStaticMarkup(<CancerMenuItems current="follicular-lymphoma" />);

  it('links every cancer to its agent page', () => {
    expect(html.match(/href="\/dashboard\/[^"/]+\/agent"/g)).toHaveLength(28);
    expect(html).toContain('href="/dashboard/cutaneous-melanoma/agent"');
    expect(html).toContain('href="/dashboard/follicular-lymphoma/agent"');
  });

  it('checks only the current cancer', () => {
    expect(html.match(/aria-label="Selected"/g)).toHaveLength(1);
    // The menu scrolls this item into view on open.
    expect(html.match(/aria-current="page"/g)).toHaveLength(1);
    expect(html).toMatch(/href="\/dashboard\/follicular-lymphoma\/agent"[^>]*aria-current="page"|aria-current="page"[^>]*href="\/dashboard\/follicular-lymphoma\/agent"/);
  });
});
