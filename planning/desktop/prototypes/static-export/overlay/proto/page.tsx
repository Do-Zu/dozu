'use client';
// PROTOTYPE page used only by the check harness: image + locale probes.
import Image from 'next/image';
import { useLocale } from 'next-intl';
import logo from '../../icon.png';
import { LANGS } from '@/hooks/useLanguageSwitcher';
import LanguageSwitcher from '@/components/toolbar/LanguageSwitcher';

export default function ProtoPage() {
    const locale = useLocale();
    return (
        <div id="proto" data-locale={locale}>
            <p id="proto-locale">proto locale={locale} langs={LANGS.length}</p>
            <Image id="img-static" src={logo} alt="static import" width={40} height={40} />
            <Image id="img-public" src="/proto-logo.png" alt="public file" width={40} height={40} />
            <Image
                id="img-remote"
                src="https://res.cloudinary.com/dsvllb1am/image/upload/v1764839005/icon_a1vkdp.png"
                alt="remote"
                width={40}
                height={40}
            />
            <LanguageSwitcher />
        </div>
    );
}
