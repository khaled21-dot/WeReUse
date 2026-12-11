import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('../api', () => import('../test/apiMock.js'));

import { authApi, categoryApi, listingApi, ok, profileApi, resetApiMocks, userApi } from '../test/apiMock.js';
import { makeAdmin, makeUser, pngFile, renderApp } from '../test/helpers.jsx';

beforeEach(() => {
  resetApiMocks();
  authApi.me.mockImplementation(() => ok({ user: makeUser({ verificationStatus: 'verified' }) }));
});

describe('cropping photos before they are uploaded', () => {
  it('each new listing photo opens the crop dialog: add it as it is, or skip it', async () => {
    const user = userEvent.setup();
    categoryApi.listActive.mockImplementation(() => ok({ categories: [{ id: 'c1', name: 'Electronics' }] }));
    renderApp('/listings/new');
    await user.upload(await screen.findByTestId('photo-input'), [pngFile('desk.png'), pngFile('lamp.png')]);

    let dialog = await screen.findByRole('dialog', { name: 'Crop the photo' });
    expect(within(dialog).getByText('2 photos waiting')).toBeInTheDocument();
    expect(within(dialog).getByRole('group', { name: 'Shape' })).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Add as it is' }));

    dialog = await screen.findByRole('dialog', { name: 'Crop the photo' }); // the second one
    expect(within(dialog).queryByText(/photos waiting/)).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' })); // skipped
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByText(/1 of 5 photos/)).toBeInTheDocument();
    expect(screen.getByAltText('Photo 1: desk.png')).toBeInTheDocument();

    // an added photo can be cropped again; Esc closes without a change
    await user.click(screen.getByRole('button', { name: 'Crop photo 1' }));
    expect(await screen.findByRole('dialog', { name: 'Crop photo 1' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByText(/1 of 5 photos/)).toBeInTheDocument();
  });

  it('a new profile photo is cropped in a circle first; cancelling uploads nothing', async () => {
    const user = userEvent.setup();
    renderApp('/profile');
    await user.upload(await screen.findByLabelText('Choose a profile photo'), pngFile('me.png'));
    const dialog = await screen.findByRole('dialog', { name: 'Crop your profile photo' });
    expect(within(dialog).queryByRole('group', { name: 'Shape' })).not.toBeInTheDocument(); // always square
    expect(within(dialog).getByRole('button', { name: 'Save photo' })).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(profileApi.uploadAvatar).not.toHaveBeenCalled();
  });
});

const profileData = (avatar) => ({
  profile: { id: 's1', name: 'Karim Seller', avatar, department: 'EEE', batch: '40', studentId: '241-35-001', memberSince: '2026-01-01', isVerified: true, rating: 0, ratingCount: 0, stats: { activeListings: 0, sold: 0 }, isMe: false },
  listings: [],
  reviews: [],
  viewer: { canRate: false, canReport: false, myRating: null, hasOpenReport: false },
});

describe("seeing someone's profile photo", () => {
  it('opens full size on click and closes with Esc', async () => {
    const user = userEvent.setup();
    userApi.profile.mockImplementation(() => ok(profileData('karim.jpg')));
    renderApp('/users/s1');
    await user.click(await screen.findByRole('button', { name: "View Karim Seller's profile photo" }));
    const dialog = await screen.findByRole('dialog', { name: "Karim Seller's profile photo" });
    expect(within(dialog).getByRole('img', { name: "Karim Seller's profile photo" }).getAttribute('src')).toMatch(/karim\.jpg$/);
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it("an admin's profile shows their photo and the Admin badge, not a student ID", async () => {
    const data = profileData('admin-photo.jpg');
    Object.assign(data.profile, { name: 'Site Admin', isAdmin: true, adminBadge: { label: 'Admin', color: '#FFD700' }, studentId: null, department: 'WeReUse admin' });
    userApi.profile.mockImplementation(() => ok(data));
    renderApp('/users/s1');
    const heading = await screen.findByRole('heading', { level: 1, name: /Site Admin/ });
    expect(within(heading).getByText('Admin')).toBeInTheDocument();
    expect(within(heading).queryByText('Verified student')).not.toBeInTheDocument();
    expect(screen.queryByText('Student ID')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: "View Site Admin's profile photo" })).toBeInTheDocument();
  });

  it("another admin sees the admin's university ID, like on a student's profile", async () => {
    authApi.me.mockImplementation(() => ok({ user: makeAdmin() }));
    const data = profileData(null);
    Object.assign(data.profile, { name: 'Rina Akter', isAdmin: true, adminBadge: { label: 'Admin', color: '#FFD700' }, studentId: 'ADMIN-0202' });
    userApi.profile.mockImplementation(() => ok(data));
    renderApp('/users/s1');
    await screen.findByRole('heading', { level: 1, name: /Rina Akter/ });
    expect(screen.getByText('Student ID')).toBeInTheDocument();
    expect(screen.getByText('ADMIN-0202')).toBeInTheDocument();
  });

  it('no photo: only the initials, nothing to open', async () => {
    userApi.profile.mockImplementation(() => ok(profileData(null)));
    renderApp('/users/s1');
    await screen.findByRole('heading', { level: 1, name: /Karim Seller/ });
    expect(screen.queryByRole('button', { name: /profile photo/ })).not.toBeInTheDocument();
  });
});

describe('loading skeletons', () => {
  it('an item page shows placeholder shapes while it loads', async () => {
    listingApi.get.mockImplementation(() => new Promise(() => {})); // never answers
    renderApp('/listings/l1');
    const status = await screen.findByRole('status', { name: 'Loading item' });
    expect(status).toHaveAttribute('aria-busy', 'true');
    expect(status.querySelectorAll('.animate-pulse').length).toBeGreaterThan(5);
  });
});
