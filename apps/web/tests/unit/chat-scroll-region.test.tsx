import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ChatScrollRegion } from '../../src/features/chat/ui/chat-scroll-region';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('follows the latest message at the bottom and anchors earlier history while reading', () => {
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (this: HTMLElement) {
    return this.parentElement ? [...this.parentElement.children].indexOf(this) * 100 : 0;
  });
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(function (this: HTMLElement) {
    return this.querySelectorAll('[data-message-id]').length * 100;
  });
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(100);

  function history(ids: string[]) {
    return (
      <ChatScrollRegion firstId={ids.at(0)} lastId={ids.at(-1)}>
        <ol>{ids.map((id) => <li key={id} data-message-id={id}>{id}</li>)}</ol>
      </ChatScrollRegion>
    );
  }
  const { rerender } = render(history(['b', 'c', 'd']));
  const region = screen.getByRole('region');
  rerender(history(['b', 'c', 'd', 'e']));
  expect(region.scrollTop).toBe(region.scrollHeight);
  region.scrollTop = 60;
  fireEvent.scroll(region);
  rerender(history(['b', 'c', 'd', 'e', 'f']));
  expect(region.scrollTop).toBe(60);
  rerender(history(['a', 'b', 'c', 'd', 'e', 'f']));
  expect(region.scrollTop).toBe(160);
});

it('anchors a prepended page even if a new message arrives in the same render at the bottom', () => {
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (this: HTMLElement) {
    return this.parentElement ? [...this.parentElement.children].indexOf(this) * 100 : 0;
  });
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(function (this: HTMLElement) {
    return this.querySelectorAll('[data-message-id]').length * 100;
  });
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(200);

  function history(ids: string[]) {
    return (
      <ChatScrollRegion firstId={ids.at(0)} lastId={ids.at(-1)}>
        <ol>{ids.map((id) => <li key={id} data-message-id={id}>{id}</li>)}</ol>
      </ChatScrollRegion>
    );
  }
  const { rerender } = render(history(['c', 'd', 'e']));
  const region = screen.getByRole('region');
  region.scrollTop = 100;
  fireEvent.scroll(region);
  rerender(history(['a', 'b', 'c', 'd', 'e', 'f']));
  expect(region.scrollTop).toBe(300);
});

it('keeps the retry control at the bottom visible when the last bubble grows in place', () => {
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(function (this: HTMLElement) {
    return this.querySelector('button') ? 440 : 400;
  });
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(200);

  function history(failed: boolean) {
    return (
      <ChatScrollRegion firstId="a" lastId="b">
        <ol>
          <li data-message-id="a">Previous message</li>
          <li data-message-id="b">{failed ? <button type="button">Повторить</button> : 'Отправляется…'}</li>
        </ol>
      </ChatScrollRegion>
    );
  }
  const { rerender } = render(history(false));
  const region = screen.getByRole('region');
  region.scrollTop = 200;
  fireEvent.scroll(region);
  rerender(history(true));
  expect(region.scrollTop).toBe(region.scrollHeight);
});

it('keeps following the end when a scroll event arrives before the resize observer', async () => {
  let resize = () => {};
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: () => void) { resize = callback; }
    observe() {}
    disconnect() {}
  });
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(800);
  const height = vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600);
  render(<ChatScrollRegion>History</ChatScrollRegion>);
  const region = screen.getByRole('region');
  region.scrollTop = 200;
  height.mockReturnValue(350);
  fireEvent.scroll(region);
  resize();
  await new Promise(requestAnimationFrame);
  expect(region.scrollTop).toBe(region.scrollHeight);
});
