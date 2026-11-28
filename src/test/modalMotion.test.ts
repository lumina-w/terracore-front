/// <reference types="node" />
import { describe, expect, it } from 'vitest'
import { CARD_FRAMES, MODAL_EASE, MODAL_MOTION_MS, REVERSE } from '@/lib/modalMotion'
import { readFileSync } from 'node:fs'

const css = readFileSync('src/index.css', 'utf8')

// The exit is the opening played backwards, so both must stay the same animation:
// the CSS keyframes that open a modal and the frames `ModalLayer` reverses to close it.
describe('modal motion', () => {
  it('closes with the opening reversed', () => {
    expect(REVERSE.direction).toBe('reverse')
    expect(REVERSE.duration).toBe(MODAL_MOTION_MS)
    expect(REVERSE.easing).toBe(MODAL_EASE)
  })

  it('reverses the same scale and timing the CSS opens with', () => {
    const from = CARD_FRAMES[0].transform as string
    expect(css).toMatch(
      new RegExp(
        `@keyframes tc-modal-in \\{\\s*from \\{\\s*opacity: 0;\\s*transform: ${from.replace(/[().]/g, '\\$&')};`,
      ),
    )
    expect(css).toContain(`tc-modal-in ${MODAL_MOTION_MS}ms ${MODAL_EASE} backwards`)
    expect(css).toContain(`tc-backdrop-in ${MODAL_MOTION_MS}ms ${MODAL_EASE} backwards`)
  })
})
