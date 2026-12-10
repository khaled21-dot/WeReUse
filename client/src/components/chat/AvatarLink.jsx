import { Link } from 'react-router-dom';
import Avatar from './Avatar';

/** A profile photo that opens the person's profile page when clicked. */
export default function AvatarLink({ to, name, label, ...avatarProps }) {
  return (
    <Link
      to={to}
      aria-label={label || `View ${name}'s profile`}
      title={label || `View ${name}'s profile`}
      className="shrink-0 rounded-full transition hover:opacity-85 hover:ring-2 hover:ring-blue-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
    >
      <Avatar name={name} {...avatarProps} />
    </Link>
  );
}
