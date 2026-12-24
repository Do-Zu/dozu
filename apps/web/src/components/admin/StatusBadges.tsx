import { Badge } from '@/components/ui/badge';

export function AvailabilityBadge({ isAvailable }: { isAvailable: boolean }) {
    return (
        <Badge 
            className={isAvailable 
                ? 'bg-success hover:bg-success/90 text-white' 
                : 'bg-destructive hover:bg-destructive/90 text-white'
            }
        >
            {isAvailable ? 'Available' : 'Unavailable'}
        </Badge>
    );
}

export function DefaultBadge({ isDefault }: { isDefault: boolean }) {
    if (!isDefault) return null;
    return (
        <Badge className="bg-gradient-to-r from-gradient-from to-gradient-to text-white">
            Default
        </Badge>
    );
}

