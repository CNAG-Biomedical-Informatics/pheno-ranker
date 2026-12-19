import {fireEvent, render, screen, within} from '@testing-library/react'
import {expect, it, vi} from 'vitest'
import ToolsMenu from './ToolsMenu'

it('groups tools by task in workflow order without changing the source array', () => {
  const operations = ['csv', 'summary', 'simulate', 'pdf', 'qr-encode', 'qr-decode'].map(id => ({id, label: id, description: '', available: true, options: [], input: {files: []}}))
  const onSelect = vi.fn()
  render(<ToolsMenu operations={operations} disabled={false} onSelect={onSelect}/>)
  fireEvent.click(screen.getByRole('button', {name: 'Tools'}))
  const menu = within(screen.getByRole('group', {name: 'Companion tools'}))
  const groups = menu.getAllByRole('group')
  expect(groups.map(group => group.getAttribute('aria-label'))).toEqual(['Prepare data', 'Explore data', 'QR codes and reports'])
  expect(groups.map(group => within(group).getAllByRole('button').map(button => button.textContent))).toEqual([
    ['simulate', 'csv'], ['summary'], ['qr-encode', 'qr-decode', 'pdf'],
  ])
  const buttons = menu.getAllByRole('button')
  expect(operations.map(item => item.id)).toEqual(['csv', 'summary', 'simulate', 'pdf', 'qr-encode', 'qr-decode'])
  for (const button of buttons) {
    expect(button.querySelector('svg.tool-icon')).toHaveAttribute('aria-hidden', 'true')
    expect(button).toHaveAccessibleName(button.textContent!)
  }
  fireEvent.click(buttons[0])
  expect(onSelect).toHaveBeenCalledWith('simulate')
  expect(screen.getByRole('button', {name: 'Tools'})).toHaveFocus()
})

it('omits empty groups and keeps disabled and ungrouped tools visible', () => {
  const operations = ['summary', 'new-tool'].map(id => ({id, label: id, description: '', available: id !== 'summary', options: [], input: {files: []}}))
  const onSelect = vi.fn()
  render(<ToolsMenu operations={operations} disabled={false} onSelect={onSelect}/>)
  fireEvent.click(screen.getByRole('button', {name: 'Tools'}))
  expect(screen.queryByRole('group', {name: 'Prepare data'})).not.toBeInTheDocument()
  expect(screen.queryByRole('group', {name: 'QR codes and reports'})).not.toBeInTheDocument()
  expect(screen.getByRole('button', {name: 'summary'})).toBeDisabled()
  fireEvent.click(within(screen.getByRole('group', {name: 'Other tools'})).getByRole('button'))
  expect(onSelect).toHaveBeenCalledWith('new-tool')
})
