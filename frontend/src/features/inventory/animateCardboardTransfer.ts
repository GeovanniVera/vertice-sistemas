const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Animates a cardboard crate transfer between two [data-panel-id][data-slot-idx] elements.
 */
export async function animateCardboardTransfer(
  srcPanelId: string,
  srcSlotIdx: number,
  dstPanelId: string,
  dstSlotIdx: number,
  itemLabel: string,
  setAnimating: (active: boolean) => void,
  commitFn: () => void
): Promise<void> {
  const srcEl = document.querySelector<HTMLElement>(`[data-panel-id="${srcPanelId}"][data-slot-idx="${srcSlotIdx}"]`);
  const dstEl = document.querySelector<HTMLElement>(`[data-panel-id="${dstPanelId}"][data-slot-idx="${dstSlotIdx}"]`);
  if (!srcEl || !dstEl) {
    commitFn();
    return;
  }

  setAnimating(true);
  try {
    const srcRect = srcEl.getBoundingClientRect();
    const dstRect = dstEl.getBoundingClientRect();

    srcEl.classList.add('anim-closing');
    await wait(160);
    srcEl.classList.remove('anim-closing');
    if (srcPanelId !== 'HANDS') {
      srcEl.classList.add('in-transit-empty');
    }

    const sizeW = Math.max(52, Math.min(86, srcRect.width));
    const sizeH = Math.max(52, Math.min(86, srcRect.height));
    const flyEl = document.createElement('div');
    flyEl.className = 'flying-crate';
    flyEl.style.width = `${sizeW}px`;
    flyEl.style.height = `${sizeH}px`;
    flyEl.style.left = `${srcRect.left + srcRect.width / 2 - sizeW / 2}px`;
    flyEl.style.top = `${srcRect.top + srcRect.height / 2 - sizeH / 2}px`;
    flyEl.innerHTML = `<div class="fly-label">${itemLabel}</div>`;
    document.body.appendChild(flyEl);

    const dx = dstRect.left + dstRect.width / 2 - (srcRect.left + srcRect.width / 2);
    const dy = dstRect.top + dstRect.height / 2 - (srcRect.top + srcRect.height / 2);
    const arcLift = Math.min(76, Math.max(24, Math.abs(dx) * 0.12));

    const flight = flyEl.animate(
      [
        { transform: 'translate(0px, 0px) scale(1)' },
        { transform: `translate(${dx * 0.5}px, ${dy * 0.5 - arcLift}px) scale(1.12)` },
        { transform: `translate(${dx}px, ${dy}px) scale(1)` },
      ],
      { duration: 280, easing: 'cubic-bezier(0.25, 0.46, 0.45, 0.94)', fill: 'forwards' }
    );
    await flight.finished;
    flyEl.remove();

    commitFn();
    await wait(20);
    srcEl.classList.remove('in-transit-empty');

    const landedEl = document.querySelector<HTMLElement>(`[data-panel-id="${dstPanelId}"][data-slot-idx="${dstSlotIdx}"]`);
    if (landedEl) {
      landedEl.classList.add('anim-placing');
      await wait(100);
      landedEl.classList.remove('anim-placing');
      landedEl.classList.add('anim-opening');
      await wait(190);
      landedEl.classList.remove('anim-opening');
    }
  } finally {
    setAnimating(false);
  }
}
