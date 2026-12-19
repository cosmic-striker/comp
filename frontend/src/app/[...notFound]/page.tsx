import { notFound } from 'next/navigation';
import Curly404Page from '@/components/curly404/Curly404Page';

export default function NotFoundCatchAll() {
  notFound();
  return (
    <Curly404Page
      theme="cyan"
      headline="This competition route is off the grid."
      homeUrl="/"
    />
  );
}
