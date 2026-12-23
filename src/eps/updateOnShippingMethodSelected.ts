import {
    changeShippingLine,
    estimateTaxes,
    getOrderInitialData,
    getShippingAddress,
    getShippingLines,
    IApiReturnObject,
    IShippingLine,
    setTaxes
} from '@boldcommerce/checkout-frontend-library';
import {API_RETRY} from 'src/constants';
import {rememberWalletShippingTap} from 'src/utils/shippingLineChoice';

export async function updateOnShippingMethodSelected(option: IShippingLine): Promise<void> {
    const {general_settings} = getOrderInitialData();
    const rsaEnabled = general_settings.checkout_process.rsa_enabled;
    const address = getShippingAddress();

    // a tap in the wallet's own option list (Apple Pay, Google Pay, PayPal sheet) is the shopper's choice (the option the sheet already shows is not a tap)
    rememberWalletShippingTap(option);
    const response = await changeShippingLine(option.id, API_RETRY);
    if (response.success) {
        const shippingLinesResponse = await getShippingLines(API_RETRY);
        let taxResponse: IApiReturnObject;

        if (rsaEnabled) {
            taxResponse = await estimateTaxes(address, API_RETRY);
        } else {
            taxResponse = await setTaxes(API_RETRY);
        }

        if (shippingLinesResponse.success && taxResponse.success) {
            return;
        }
    }
}