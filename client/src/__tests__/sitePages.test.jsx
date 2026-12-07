import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('../api', () => import('../test/apiMock.js'));

import { authApi, fail, ok, resetApiMocks, siteApi } from '../test/apiMock.js';
import { makeAdmin, makeUser, renderApp } from '../test/helpers.jsx';

const INFO = {
  about: 'WeReUse is the campus marketplace.\n\nStudents sell, swap and donate.',
  contact: { email: 'help@wereuse.example', phone: '+880 1712-345678', address: 'DIU Smart City', hours: 'Sun-Thu, 9am-5pm', note: '' },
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
    await waitFor(() => expect(siteApi.update).toHaveBeenCalledWith({ about: 'New about text for WeReUse.', contact: INFO.contact }));
    expect(await screen.findByText('New about text for WeReUse.')).toBeInTheDocument();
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
    expect(siteApi.update).toHaveBeenLastCalledWith({ about: INFO.about, contact: { ...INFO.contact, email: 'office@wereuse.example' } });
  });
});
