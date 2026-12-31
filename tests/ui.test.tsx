// @vitest-environment jsdom
import { test, expect } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { Badge, Button } from '../frontend/src/core'
test('keyboard native button triggers action and status has text', () => {
  let clicked = false
  render(
    <>
      <Button onClick={() => (clicked = true)}>Submit</Button>
      <Badge value="Critical" />
    </>,
  )
  fireEvent.click(screen.getByRole('button', { name: 'Submit' }))
  expect(clicked).toBe(true)
  expect(screen.getByText('Critical')).toBeTruthy()
})
