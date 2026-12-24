// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import App from './App.jsx'

const input = () => screen.getByRole('textbox')
const announcement = () => screen.getByRole('region', { name: 'Chat with Steve Jobs' })
    .querySelector('[role="status"][aria-live="polite"]')
const send = text => {
    fireEvent.change(input(), { target: { value: text } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))
}
const tick = ms => act(async () => { await vi.advanceTimersByTimeAsync(ms) })

let messages
let backendOnline
let serverEnded
beforeEach(async () => {
    vi.useFakeTimers()
    messages = []
    backendOnline = true
    serverEnded = false
    vi.stubGlobal('matchMedia', () => ({ matches: false }))
    vi.stubGlobal('fetch', vi.fn(async (url, options) => {
        if (url.startsWith('/api/mood?')) {
            return backendOnline
                ? Response.json({ mood: serverEnded ? 0 : 50, ended: serverEnded })
                : new Response(null, { status: 503 })
        }
        if (url === '/api/mood/reset') return Response.json({ mood: 50 })
        const { message } = JSON.parse(options.body)
        messages.push(message)
        if (message === '@') return Response.json({ reply: 'Ten seconds left.', mood: 50 })
        if (message === '#') return Response.json({ reply: 'Goodbye.', ended: true, mood: 0 })
        if (message === 'second insult') {
            serverEnded = true
            return Response.json({ reply: 'We are done here.', ended: true, mood: 0 })
        }
        if (message === 'failed request') return new Response(null, { status: 503 })
        if (message === 'Pixar') return Response.json({ reply: 'Let’s talk about Pixar.', mood: 50 })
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

test('a finished reply updates the mounted live region and keeps focus on Send', async () => {
    const liveRegion = announcement()
    const conversation = screen.getByRole('log', { name: 'Conversation' })
    const sendButton = screen.getByRole('button', { name: 'Send' })
    expect(liveRegion.textContent).toMatch(/^Steve: I'm Steve/)
    expect(liveRegion.getAttribute('aria-atomic')).toBe('true')
    expect(conversation.getAttribute('aria-live')).toBe('off')

    sendButton.focus()
    send('Apple Watch')
    await tick(500)
    expect(liveRegion.textContent).toMatch(/^Steve: I'm Steve/)
    expect(within(conversation).getByText('Steve is thinking')).toBeTruthy()

    await tick(1500)
    expect(announcement()).toBe(liveRegion)
    expect(liveRegion.textContent).toBe('Steve: After my time. Discuss the iPhone?')
    expect(within(conversation).getByText('After my time. Discuss the iPhone?')).toBeTruthy()
    expect(document.activeElement).toBe(sendButton)

    const previousContent = liveRegion.firstElementChild
    send('Apple Watch again')
    await tick(2100)
    expect(liveRegion.textContent).toBe('Steve: After my time. Discuss the iPhone?')
    expect(liveRegion.firstElementChild).not.toBe(previousContent)
})

test('replies completed together are included and failed requests are announced', async () => {
    send('Apple Watch')
    send('Pixar')
    await tick(2100)
    expect(announcement().textContent).toBe('Steve: After my time. Discuss the iPhone? Steve: Let’s talk about Pixar.')

    send('failed request')
    await tick(2100)
    expect(announcement().textContent).toBe('Could not get a reply. Please try again.')
})

test('no greeting timeout, then warning, withdrawal and a new conversation', async () => {
    const status = within(screen.getByRole('region', { name: 'Chat status' }))
    expect(status.getByText('Steve Jobs is online')).toBeTruthy()
    await tick(95000)
    expect(messages).toEqual([])
    send('hello')
    await tick(2100)
    await tick(49000)
    expect(messages).toEqual(['hello'])
    await tick(1500)
    expect(screen.getByText('Ten seconds left.')).toBeTruthy()
    expect(announcement().textContent).toBe('Steve: Ten seconds left.')
    await tick(10500)
    expect(input().readOnly).toBe(true)
    expect(announcement().textContent).toBe('Steve: Goodbye.')
    expect(status.getByText('Backend online · Steve Jobs has left')).toBeTruthy()
    expect(status.queryByText('Steve Jobs is online')).toBeNull()
    expect(status.queryByText(/^Mood:/)).toBeNull()

    backendOnline = false
    await tick(5000)
    expect(status.getByText('Steve Jobs is offline')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Start a new session' }).getAttribute('aria-disabled')).toBe('true')

    backendOnline = true
    await tick(5000)
    expect(status.getByText('Backend online · Steve Jobs has left')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Start a new session' }))
    await tick(0)
    expect(input().readOnly).toBe(false)
    expect(screen.queryByText('Goodbye.')).toBeNull()
    expect(input()).toBe(document.activeElement)
    expect(status.getByText('Steve Jobs is online')).toBeTruthy()
    expect(announcement().textContent).toMatch(/^Steve: I'm Steve/)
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

test('a user message can end the session, with the final reply before the left notice', async () => {
    // Status checks run every five seconds, so this one lands while the reply is pending.
    await tick(4000)
    send('second insult')
    await tick(1500)
    expect(screen.queryByText('Steve Jobs left')).toBeNull()
    expect(screen.queryByText('We are done here.')).toBeNull()

    await tick(600)
    const conversation = screen.getByRole('log', { name: 'Conversation' }).textContent
    expect(conversation.indexOf('We are done here.')).toBeGreaterThan(-1)
    expect(conversation.indexOf('Steve Jobs left')).toBeGreaterThan(conversation.indexOf('We are done here.'))
    expect(input().readOnly).toBe(true)
    serverEnded = false
    fireEvent.click(screen.getByRole('button', { name: 'Start a new session' }))
    await tick(0)
    expect(input().readOnly).toBe(false)
    expect(document.activeElement).toBe(input())
    expect(screen.queryByText('Steve Jobs left')).toBeNull()
})
