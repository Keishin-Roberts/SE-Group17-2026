// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import App from './App.jsx'

const input = () => screen.getByRole('textbox')
const send = text => {
    fireEvent.change(input(), { target: { value: text } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
}
const tick = ms => act(async () => { await vi.advanceTimersByTimeAsync(ms) })

let messages
beforeEach(async () => {
    vi.useFakeTimers()
    messages = []
    vi.stubGlobal('matchMedia', () => ({ matches: false }))
    vi.stubGlobal('fetch', vi.fn(async (url, options) => {
        if (url.startsWith('/api/mood?')) return Response.json({ mood: 50, ended: false })
        if (url === '/api/mood/reset') return Response.json({ mood: 50 })
        const { message } = JSON.parse(options.body)
        messages.push(message)
        if (message === '@') return Response.json({ reply: 'Ten seconds left.', mood: 50 })
        if (message === '#') return Response.json({ reply: 'Goodbye.', ended: true, mood: 0 })
        return Response.json({ reply: 'After my time.', followUp: 'Discuss the iPhone?', mood: 50 })
    }))
    render(<App />)
    await tick(0)
})

afterEach(() => {
    cleanup()
    localStorage.clear()
    vi.unstubAllGlobals()
    vi.useRealTimers()
})

test('the chat, status and accessibility settings have named regions', () => {
    const chat = screen.getByRole('region', { name: 'Chat with Steve Jobs' })
    const status = screen.getByRole('region', { name: 'Chat status' })
    expect(chat.contains(input())).toBe(true)
    expect(status.contains(screen.getByRole('button', { name: 'Reset mood' }))).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: 'Open accessibility settings' }))
    const settings = screen.getByRole('region', { name: 'Accessibility' })
    expect(settings.contains(screen.getByRole('checkbox', { name: 'Inactivity timer' }))).toBe(true)
})

test('reset keeps the transcript and an unfinished draft', async () => {
    send('Apple Watch')
    await tick(2100)
    fireEvent.change(input(), { target: { value: 'yes' } })
    fireEvent.click(screen.getByRole('button', { name: 'Reset mood' }))
    await tick(0)
    expect(input().value).toBe('yes')
    expect(screen.getByText('After my time. Discuss the iPhone?')).toBeTruthy()
    const calls = fetch.mock.calls.filter(([url]) => ['/api/chat', '/api/mood/reset'].includes(url))
    expect(calls).toHaveLength(2)
    expect(JSON.parse(calls[1][1].body).sessionId).toBe(JSON.parse(calls[0][1].body).sessionId)
})

test('no greeting timeout, then warning, withdrawal and a new conversation', async () => {
    await tick(95000)
    expect(messages).toEqual([])
    send('hello')
    await tick(2100)
    await tick(49000)
    expect(messages).toEqual(['hello'])
    await tick(1500)
    expect(screen.getByText('Ten seconds left.')).toBeTruthy()
    await tick(10500)
    expect(input().readOnly).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Start a new session' }))
    await tick(0)
    expect(input().readOnly).toBe(false)
    expect(screen.queryByText('Goodbye.')).toBeNull()
    expect(input()).toBe(document.activeElement)
})

test('editing a draft cancels the final countdown', async () => {
    send('hello')
    await tick(2100)
    await tick(50500)
    expect(messages).toEqual(['hello', '@'])
    fireEvent.change(input(), { target: { value: 'still typing' } })
    await tick(11000)
    expect(messages).toEqual(['hello', '@'])
})

test('the timer switch prevents withdrawal and Escape returns focus', async () => {
    const toggle = screen.getByRole('button', { name: 'Open accessibility settings' })
    fireEvent.click(toggle)
    const timer = screen.getByRole('checkbox', { name: 'Inactivity timer' })
    fireEvent.click(timer)
    fireEvent.keyDown(timer, { key: 'Escape' })
    expect(document.activeElement).toBe(toggle)
    send('hello')
    await tick(2100)
    await tick(95000)
    expect(messages).toEqual(['hello'])
})

test('invalid input stays local and gives an accessible error', () => {
    for (const message of ['@', '#', 'a'.repeat(151)]) {
        send(message)
        expect(screen.getByRole('alert').id).toBe(input().getAttribute('aria-describedby'))
    }
    expect(messages).toEqual([])
})
