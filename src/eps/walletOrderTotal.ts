// The order total the wallet sheet was last given (through onRequireOrderData), so that the check before payment can
// tell if Bold's total is still the amount the shopper is approving. Three states:
// - never recorded (no amount from the SDK, e.g. PayPal through Bold): nothing to compare;
// - recorded: Bold's total must equal it;
// - stale: the page changed the order after the amount was recorded, so it can't be trusted; the check fails closed
//   until onRequireOrderData records a fresh amount.
let walletOrderTotalShown: number | undefined;
let walletOrderTotalStale = false;

export function setWalletOrderTotalShown(total: number): void {
    walletOrderTotalShown = total;
    walletOrderTotalStale = false;
}

// back to "never recorded"
export function resetWalletOrderTotal(): void {
    walletOrderTotalShown = undefined;
    walletOrderTotalStale = false;
}

// the page changed the order: a recorded amount is stale. With nothing recorded there is nothing to go stale.
export function markWalletOrderTotalStale(): void {
    if (walletOrderTotalShown !== undefined) {
        walletOrderTotalStale = true;
    }
}

export function getWalletOrderTotalShown(): number | undefined {
    return walletOrderTotalShown;
}

export function isWalletOrderTotalStale(): boolean {
    return walletOrderTotalStale;
}
