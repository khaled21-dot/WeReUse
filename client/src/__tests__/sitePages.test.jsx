import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('../api', () => import('../test/apiMock.js'));

import { authApi, fail, ok, resetApiMocks, siteApi } from '../test/apiMock.js';
import { makeAdmin, makeUser, renderApp } from '../test/helpers.jsx';

const INFO = {
  about: 'WeReUse is the campus marketplace.\n\nStudents sell, swap and donate.',
  vision: 'Nothing useful on campus goes to waste.',
  contact: { email: 'help@wereuse.example', phone: '+880 1712-345678', address: 'DIU Smart City', hours: 'Sun-Thu, 9am-5pm', note: '', facebook: 'https://facebook.com/wereuse', twitter: '' },
};

beforeEach(() => {
  resetApiMocks();
  siteApi.get.mockImplementation(() => ok(INFO));
});

describe('the footer', () => {
  it('links to About, Contact and Help - and no longer shows the project credit', async () => {
    renderApp('/');
    const footer = await screen.findByRole('navigation', { name: 'Footer' });
    expect(within(footer).getByRole('link', { name: 'About' })).toHaveAttribute('href', '/about');
    expect(within(footer).getByRole('link', { name: 'Contact' })).toHaveAttribute('href', '/contact');
    expect(within(footer).getByRole('link', { name: 'Help' })).toBeInTheDocument();
    expect(within(footer).queryByRole('link', { name: 'Browse' })).not.toBeInTheDocument();
    expect(within(footer).queryByRole('link', { name: 'Pickup map' })).not.toBeInTheDocument();
    expect(screen.queryByText(/SE-331/)).not.toBeInTheDocument();
  });
});

describe('contact icons in the footer', () => {
  it('shows each contact detail the admins entered as a working link, and skips empty ones', async () => {
    renderApp('/');
    const icons = await screen.findByRole('list', { name: 'Contact WeReUse' });
    expect(within(icons).getByRole('link', { name: 'Send an email to help@wereuse.example' })).toHaveAttribute('href', 'mailto:help@wereuse.example');
    expect(within(icons).getByRole('link', { name: 'Call +880 1712-345678' })).toHaveAttribute('href', 'tel:+8801712345678');
    const fb = within(icons).getByRole('link', { name: 'WeReUse on Facebook' });
    expect(fb).toHaveAttribute('href', 'https://facebook.com/wereuse');
    expect(fb).toHaveAttribute('target', '_blank');
    expect(fb).toHaveAttribute('rel', 'noopener noreferrer');
    expect(within(icons).getByRole('link', { name: /Find us on the map/ })).toHaveAttribute('href', expect.stringContaining('query=DIU%20Smart%20City'));
    expect(within(icons).queryByRole('link', { name: /X \(Twitter\)/ })).not.toBeInTheDocument(); // no X link entered
  });

  it('shows no icons when there are no contact details, and never links anything but https', async () => {
    siteApi.get.mockImplementation(() => ok({ ...INFO, contact: { email: '', phone: '', address: '', hours: '', note: '', facebook: 'javascript:alert(1)', twitter: '' } }));
    renderApp('/');
    await screen.findByRole('navigation', { name: 'Footer' });
    expect(screen.queryByRole('list', { name: 'Contact WeReUse' })).not.toBeInTheDocument();
  });
});

describe('About and Contact pages', () => {
  it('visitors read them without logging in, and cannot edit', async () => {
    renderApp('/about');
    expect(await screen.findByText('Students sell, swap and donate.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Edit/ })).not.toBeInTheDocument();
  });

  it('shows the contact details as links, and hides empty ones', async () => {
    renderApp('/contact');
    expect(await screen.findByRole('link', { name: 'help@wereuse.example' })).toHaveAttribute('href', 'mailto:help@wereuse.example');
    expect(screen.getByRole('link', { name: '+880 1712-345678' })).toHaveAttribute('href', 'tel:+8801712345678');
    expect(screen.getByText('Sun-Thu, 9am-5pm')).toBeInTheDocument();
    expect(screen.queryByText('Note')).not.toBeInTheDocument();
  });

  it('the Contact page shows Facebook and X (Twitter) as links', async () => {
    siteApi.get.mockImplementation(() => ok({ ...INFO, contact: { ...INFO.contact, twitter: 'https://x.com/wereuse' } }));
    renderApp('/contact');
    expect(await screen.findByRole('link', { name: 'facebook.com/wereuse' })).toHaveAttribute('href', 'https://facebook.com/wereuse');
    expect(screen.getByRole('link', { name: 'x.com/wereuse' })).toHaveAttribute('href', 'https://x.com/wereuse');
  });

  it('an admin adds an X (Twitter) link; the footer icon appears straight away', async () => {
    authApi.me.mockImplementation(() => ok({ user: makeAdmin() }));
    siteApi.update.mockImplementation((body) =>
      Promise.resolve({ data: { success: true, message: 'Saved.', data: { ...body, contact: { ...body.contact, twitter: 'https://x.com/wereuse' } } } })
    );
    const user = userEvent.setup();
    renderApp('/contact');
    await user.click(await screen.findByRole('button', { name: 'Edit contact details' }));
    await user.type(screen.getByLabelText(/X \(Twitter\)/), '@wereuse');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(siteApi.update).toHaveBeenCalled());
    expect(siteApi.update.mock.calls[0][0].contact.twitter).toBe('@wereuse');
    const icons = screen.getByRole('list', { name: 'Contact WeReUse' });
    expect(await within(icons).findByRole('link', { name: 'WeReUse on X (Twitter)' })).toHaveAttribute('href', 'https://x.com/wereuse');
  });

  it('a student is not offered the edit button', async () => {
    authApi.me.mockImplementation(() => ok({ user: makeUser() }));
    renderApp('/contact');
    expect(await screen.findByRole('link', { name: 'help@wereuse.example' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Edit/ })).not.toBeInTheDocument();
  });

  it('an admin edits the About text', async () => {
    authApi.me.mockImplementation(() => ok({ user: makeAdmin() }));
    siteApi.update.mockImplementation((body) => Promise.resolve({ data: { success: true, message: 'The About and Contact pages were saved.', data: body } }));
    const user = userEvent.setup();
    renderApp('/about');
    await user.click(await screen.findByRole('button', { name: 'Edit About page' }));
    const box = screen.getByLabelText('About text');
    await user.clear(box);
    await user.type(box, 'New about text for WeReUse.');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(siteApi.update).toHaveBeenCalledWith({ about: 'New about text for WeReUse.', vision: INFO.vision, contact: INFO.contact }));
    expect(await screen.findByText('New about text for WeReUse.')).toBeInTheDocument();
  });

  it('shows "Our vision" to everyone; visitors cannot edit it', async () => {
    renderApp('/about');
    const box = await screen.findByRole('region', { name: 'Our vision' });
    expect(within(box).getByText('Nothing useful on campus goes to waste.')).toBeInTheDocument();
    expect(within(box).queryByRole('button', { name: /Edit/ })).not.toBeInTheDocument();
  });

  it('an empty vision hides the box from visitors', async () => {
    siteApi.get.mockImplementation(() => ok({ ...INFO, vision: '' }));
    renderApp('/about');
    expect(await screen.findByText('Students sell, swap and donate.')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Our vision' })).not.toBeInTheDocument();
  });

  it('an admin edits the vision (the About text stays as it is)', async () => {
    authApi.me.mockImplementation(() => ok({ user: makeAdmin() }));
    siteApi.update.mockImplementation((body) => Promise.resolve({ data: { success: true, message: 'The About and Contact pages were saved.', data: body } }));
    const user = userEvent.setup();
    renderApp('/about');
    await user.click(await screen.findByRole('button', { name: 'Edit vision' }));
    const box = screen.getByLabelText('Our vision');
    expect(box).toHaveValue(INFO.vision);
    await user.clear(box);
    await user.type(box, 'A greener campus, one item at a time.');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(siteApi.update).toHaveBeenCalledWith({ about: INFO.about, vision: 'A greener campus, one item at a time.', contact: INFO.contact }));
    const shown = await screen.findByRole('region', { name: 'Our vision' });
    expect(within(shown).getByText('A greener campus, one item at a time.')).toBeInTheDocument();
  });

  it('an admin edits the contact details and sees field errors from the server', async () => {
    authApi.me.mockImplementation(() => ok({ user: makeAdmin() }));
    siteApi.update.mockImplementationOnce(() => fail(400, { message: 'Please fix the highlighted fields.', errors: { 'contact.email': 'Enter a valid email address' } }));
    const user = userEvent.setup();
    renderApp('/contact');
    await user.click(await screen.findByRole('button', { name: 'Edit contact details' }));
    const email = screen.getByLabelText(/^Email/);
    await user.clear(email);
    await user.type(email, 'nope');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Enter a valid email address')).toBeInTheDocument();

    siteApi.update.mockImplementation((body) => Promise.resolve({ data: { success: true, message: 'Saved.', data: body } }));
    await user.clear(email);
    await user.type(email, 'office@wereuse.example');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('link', { name: 'office@wereuse.example' })).toBeInTheDocument();
    expect(siteApi.update).toHaveBeenLastCalledWith({ about: INFO.about, vision: INFO.vision, contact: { ...INFO.contact, email: 'office@wereuse.example' } });
  });
});
