import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { I18nProvider } from '@/context/I18nProvider';
import { MobileListItem } from './MobileList';

const touch = (clientX: number, clientY = 0) => ({ touches: [{ clientX, clientY }] });

function renderItem(onEdit = vi.fn(), onDelete = vi.fn()) {
  render(
    <I18nProvider>
      <MobileListItem onEdit={onEdit} onDelete={onDelete} deleteConfirmLabel="Test row">
        <p>Test row</p>
      </MobileListItem>
    </I18nProvider>,
  );
  // The swipe handler lives on the translated content layer:
  // p -> label wrapper -> content layer.
  const el = screen.getByText('Test row').parentElement!.parentElement!;
  return { onEdit, onDelete, el };
}

function swipe(el: HTMLElement, fromX: number, toX: number, y = 0) {
  fireEvent.touchStart(el, touch(fromX, y));
  fireEvent.touchMove(el, touch(toX, y));
  fireEvent.touchEnd(el);
}

describe('MobileListItem swipe actions', () => {
  it('swiping right triggers edit', () => {
    const { onEdit, el } = renderItem();
    swipe(el, 100, 220);
    expect(onEdit).toHaveBeenCalledTimes(1);
  });

  it('swiping left opens the delete confirmation', async () => {
    const { onDelete, el } = renderItem();
    swipe(el, 220, 100);
    expect(await screen.findByText(/Êtes-vous sûr/)).toBeInTheDocument();

    const buttons = screen.getAllByRole('button', { name: /Supprimer/ });
    fireEvent.click(buttons[buttons.length - 1]);
    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it('does not trigger actions on a mostly-vertical move', () => {
    const { onEdit, el } = renderItem();
    fireEvent.touchStart(el, touch(100, 100));
    fireEvent.touchMove(el, touch(112, 220));
    fireEvent.touchEnd(el);
    expect(onEdit).not.toHaveBeenCalled();
  });
});
