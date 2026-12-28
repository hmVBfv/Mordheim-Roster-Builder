/* The sheet to send a picture, on a device with a finger: "Take a photo"
   opens the camera straight away; what it takes goes the same way as a file
   chosen in the field. */
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { polyfillDialog } from '../test/dialog.ts';
import { PictureSheet } from './PictureParts.tsx';
import { shrink } from './shrink.ts';

vi.mock('./shrink.ts', () => ({
  shrink: vi.fn(async () => ({
    bytes: new Uint8Array(2048).buffer,
    mime: 'image/webp',
    width: 800,
    height: 600,
  })),
}));

const PHOTO = () => new File([new Uint8Array([0xff, 0xd8, 0xff])], 'image.jpg', { type: 'image/jpeg' });

/** A device whose pointers include a coarse one (a finger) or not. */
function pointer(coarse: boolean) {
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: coarse && q === '(any-pointer: coarse)', media: q }));
}

function open() {
  const ref = createRef<HTMLDialogElement>();
  const view = render(
    <PictureSheet dialogRef={ref} close={() => {}} formKey={1} battles={[]} canLead={false} onSave={() => {}} />,
  );
  ref.current!.showModal();
  return {
    field: screen.getByLabelText<HTMLInputElement>('Screenshot or photo'),
    camera: view.container.querySelector<HTMLInputElement>('input[capture]'),
  };
}

beforeAll(polyfillDialog);
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.mocked(shrink).mockClear();
});

describe('a picture from the camera', () => {
  it('with a finger: “Take a photo” opens the camera, and the photo is made smaller like a chosen file', async () => {
    pointer(true);
    const { field, camera } = open();
    expect(camera).not.toBeNull();
    expect(camera!.hidden).toBe(true);
    expect(camera!.type).toBe('file');
    expect(camera!.accept).toBe('image/*');
    expect(camera!.getAttribute('capture')).toBe('environment');
    // the field itself stays as it was: a screenshot is chosen there
    expect(field.accept).toBe('image/png,image/jpeg,image/webp');
    expect(field.hasAttribute('capture')).toBe(false);
    const user = userEvent.setup();
    const opened = vi.fn();
    camera!.addEventListener('click', opened);
    await user.click(screen.getByRole('button', { name: 'Take a photo' }));
    expect(opened).toHaveBeenCalledTimes(1);
    const photo = PHOTO();
    await user.upload(camera!, photo);
    expect(shrink).toHaveBeenCalledWith(photo);
    expect(await screen.findByText(/800 × 600 · 2 KB/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Save the picture' })).toHaveProperty('disabled', false);
  });

  it('a photo replaces a chosen file: the field no longer names it, so the same file can be chosen again', async () => {
    pointer(true);
    const { field, camera } = open();
    const user = userEvent.setup();
    const file = new File([new Uint8Array([1])], 'shot.png', { type: 'image/png' });
    await user.upload(field, file);
    await user.upload(camera!, PHOTO());
    expect(field.files).toHaveLength(0);
    await user.upload(field, file);
    expect(shrink).toHaveBeenCalledTimes(3);
  });

  it('with a mouse only there is no camera button', () => {
    pointer(false);
    const { camera } = open();
    expect(camera).toBeNull();
    expect(screen.queryByRole('button', { name: 'Take a photo' })).toBeNull();
  });
});
