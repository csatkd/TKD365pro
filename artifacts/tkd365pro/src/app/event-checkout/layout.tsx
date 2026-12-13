import type { Metadata } from 'next';
import { eventCheckoutMetadata } from './metadata';

export const metadata: Metadata = eventCheckoutMetadata;

export default function EventCheckoutLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
