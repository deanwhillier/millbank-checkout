import React from 'react';
import ClassNames from 'classnames';
import {FieldSection, LockedSection, LoadingSection, ExternalPaymentGatewayIframe} from 'src/components';
import {
    useAppSelector,
    useGetIsSessionInitialized,
    useGetExternalPaymentGatewaySection,
} from 'src/hooks';
import {IExternalPaymentGatewayProps} from 'src/types';

export function ExternalPaymentGateway({loadIframeImmediately, showTitle, externalPaymentGateway} : IExternalPaymentGatewayProps): React.ReactElement {
    const {loading, isValidAddress, isValidShippingLine, notValidText, fieldSectionText, onLoad, isValidExternalLoad} = useGetExternalPaymentGatewaySection(externalPaymentGateway);
    const isSessionInitialized = useGetIsSessionInitialized();
    // The frame can take a payment by itself, so it waits while the shipping line is still being put on the order.
    // It stays mounted, and is left alone once it has started taking a payment (a bank step may need the shopper).
    const shippingBusy = useAppSelector((state) => state.isLoading.shippingLines || state.isLoading.shippingPageButton);
    const takingPayment = useAppSelector((state) => !!state.isLoading.paymentButton);
    const waitForShipping = shippingBusy && !takingPayment;

    const paymentComponent = (
        <div className={ClassNames('payment__block', {'payment__block--waiting': waitForShipping})}
            data-testid={'external-payment-gateway-block'}
            aria-busy={waitForShipping}
            {...(waitForShipping ? {inert: ''} : {})}>
            <LoadingSection className={'payment__no-valid-address'} isLoading={loading}/>
            <ExternalPaymentGatewayIframe onLoad={onLoad} externalPaymentGateway={externalPaymentGateway}/>
        </div>);

    const orderReadyForPayment = (loadIframeImmediately && isSessionInitialized)
        || (!loadIframeImmediately && isValidAddress && isValidShippingLine);
    const showIframe = loading || isValidExternalLoad || orderReadyForPayment;

    return (
        <div className={'payment'}>
            <FieldSection title={fieldSectionText} className={'payment__FieldSection'} showTitle={showTitle}>
                {
                    showIframe ?
                        paymentComponent :
                        <LockedSection classNameSection={'payment__no-valid-address'}
                            className={'payment__no-valid-address-label'}
                            text={notValidText}/>
                }
            </FieldSection>
        </div>
    );
}
