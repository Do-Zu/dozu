'use client'

import Animation404 from '@/components/animations/Animation404'
import { Button } from '@/components/ui/button'
import Link from 'next/link'

export default function NotFoundView() {
  return (
    <div className="flex items-center justify-center min-h-screen bg-background text-foreground px-4">
      <div className="flex flex-col items-center text-center">
        <Animation404 size={500} />
        <Link href="/">
          <Button className="mt-6 h-auto rounded-sm bg-brand px-6 py-2 text-base font-normal text-brand-foreground hover:bg-brand-hover">
            Go Back to Home
          </Button>
        </Link>
      </div>
    </div>
  )
}
