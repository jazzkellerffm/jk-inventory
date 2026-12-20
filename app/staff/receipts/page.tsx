import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ChevronLeft } from 'lucide-react';
import { hasSession } from '@/lib/staff/session';
import { ReceiptUpload } from './upload';
import styles from './receipts.module.css';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title:'JK Receipts',
  description:'Einkaufsbelege für den Jazzkeller Frankfurt hochladen.',
  appleWebApp:{capable:true,title:'JK Receipts'},
  icons:{apple:'/receipts/touch.png',icon:'/receipts/touch.png'},
  manifest:'/receipts.webmanifest'
};

export default async function Receipts() {
  if (!(await hasSession())) redirect('/staff?next=receipts');
  return <main className={styles.page}>
    <header className={styles.top}>
      <Link href="/staff#staff-tools"><ChevronLeft size={18} aria-hidden/> Tools</Link>
      <span>Jazzkeller Frankfurt</span>
    </header>
    <ReceiptUpload />
  </main>;
}
