const pending = new Map<string, Set<string>>();

// Text edits don't trigger validation (blur does). Browser autofill changes several fields in the same tick, and
// may never blur, so a burst of two or more distinct fields calls onBurst once, after the tick.
export function noteAddressFieldChange(type: string, field: string, onBurst: () => void): void {
    let fields = pending.get(type);
    if (!fields) {
        const newFields = new Set<string>();
        fields = newFields;
        pending.set(type, newFields);
        setTimeout(() => {
            pending.delete(type);
            if (newFields.size >= 2) {
                onBurst();
            }
        }, 0);
    }
    fields.add(field);
}
