import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { SnowProvider } from '../../src/features/appearance/ui/snow-provider';
import { SnowToggle } from '../../src/features/appearance/ui/snow-toggle';

describe('SnowToggle', () => {
  it('starts disabled and synchronizes toggles while enabling and disabling the snow layer', async () => {
    const user = userEvent.setup();
    render(
      <SnowProvider>
        <SnowToggle />
        <SnowToggle />
      </SnowProvider>,
    );

    const buttons = screen.getAllByRole('button', { name: 'Снег' });
    const layer = document.querySelector('.snow-layer');

    expect(buttons).toHaveLength(2);
    expect(buttons[0]).toHaveAttribute('aria-pressed', 'false');
    expect(buttons[0]).toHaveAttribute('title', 'Включить снег');
    expect(buttons[1]).toHaveAttribute('aria-pressed', 'false');
    expect(layer).toHaveAttribute('hidden');

    await user.click(buttons[0]);

    expect(buttons[0]).toHaveAttribute('aria-pressed', 'true');
    expect(buttons[0]).toHaveAttribute('title', 'Выключить снег');
    expect(buttons[1]).toHaveAttribute('aria-pressed', 'true');
    expect(layer).not.toHaveAttribute('hidden');
    expect(layer).toHaveAttribute('aria-hidden', 'true');

    await user.click(buttons[1]);

    expect(buttons[0]).toHaveAttribute('aria-pressed', 'false');
    expect(buttons[1]).toHaveAttribute('aria-pressed', 'false');
    expect(buttons[1]).toHaveAttribute('title', 'Включить снег');
    expect(layer).toHaveAttribute('hidden');
  });
});
