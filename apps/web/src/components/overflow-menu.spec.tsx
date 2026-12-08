import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { OverflowMenu } from '@/components/overflow-menu';

afterEach(() => {
  cleanup();
});

describe('OverflowMenu', () => {
  it('opens via click and keyboard, then runs the selected action', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();

    render(
      <OverflowMenu
        label="More actions"
        items={[
          { id: 'report', label: 'Report incorrect cover', onSelect },
        ]}
      />,
    );

    const trigger = screen.getByRole('button', { name: 'More actions' });
    expect(screen.queryByRole('menu')).toBeNull();

    await user.click(trigger);
    expect(screen.getByRole('menu')).toBeTruthy();
    await user.click(
      screen.getByRole('menuitem', { name: 'Report incorrect cover' }),
    );
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu')).toBeNull();

    trigger.focus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('menu')).toBeTruthy();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).toBeNull();
  });
});
