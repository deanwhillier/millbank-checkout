import {mocked} from 'jest-mock';
import {render} from '@testing-library/react';
import {ExternalPaymentGateway} from 'src/components/external-payment-gateway/external-payment-gateway';
import {useGetExternalPaymentGatewaySection} from 'src/hooks/useGetExternalPaymentGatewaySection';
import {ExternalPaymentGatewayIframe} from 'src/components/external-payment-gateway-iframe/externalPaymentGatewayIframe';
import {useAppSelector, useGetIsSessionInitialized} from 'src/hooks';

jest.mock('src/hooks/useGetExternalPaymentGatewaySection');
jest.mock('src/hooks/useGetIsSessionInitialized');
jest.mock('src/hooks/rootHooks');
jest.mock('src/components/external-payment-gateway-iframe/externalPaymentGatewayIframe');

const useGetExternalPaymentGatewaySectionMock = mocked(useGetExternalPaymentGatewaySection, true);
const ExternalPaymentGatewayIframeMock = mocked(ExternalPaymentGatewayIframe);
const useGetIsSessionInitializedMock = mocked(useGetIsSessionInitialized);
const useAppSelectorMock = mocked(useAppSelector, true);

function setLoading(isLoading: Record<string, boolean>) {
    useAppSelectorMock.mockImplementation((selector) => selector({isLoading} as never));
}

describe('Testing External Payment Gateway Component', () => {
    beforeEach(() => {
        jest.resetAllMocks();
        ExternalPaymentGatewayIframeMock.mockImplementation(() => <div data-testid={'iframe'} />);
        setLoading({});
    });

    test('rendering the component with iframe valid', () => {
        useGetExternalPaymentGatewaySectionMock.mockReturnValue({
            loading: false,
            isValidAddress: true,
            isValidShippingLine: true,
            notValidText: '',
            fieldSectionText: '',
            onLoad: () => 1,
            isValidExternalLoad: true,
        });
        const gateway = {
            'is_test': true,
            'iframe_url': 'testURL',
            'base_url': 'testURL',
            'public_id': 'publicID',
            'location': 'payment_method_below',
            'currency': 'USD'
        };

        const {container} = render(<ExternalPaymentGateway
            externalPaymentGateway={gateway}
            position={'payment_method_below'}
            loadIframeImmediately={false}
            showTitle={false}
            key={''}
        />);

        expect(container.getElementsByClassName('payment').length).toBe(1);
        expect(container.getElementsByClassName('hidden').length).toBe(0);
    });

    test('rendering the component with iframe disabled', () => {
        useGetIsSessionInitializedMock.mockReturnValue(false);
        useGetExternalPaymentGatewaySectionMock.mockReturnValue({
            loading: false,
            isValidAddress: true,
            isValidShippingLine: true,
            notValidText: '',
            fieldSectionText: '',
            onLoad: () => 1,
            isValidExternalLoad: true,
        });
        const gateway = {
            'is_test': true,
            'iframe_url': 'testURL',
            'base_url': 'testURL',
            'public_id': 'publicID',
            'location': 'payment_method_below',
            'currency': 'USD'
        };

        const {container} = render(<ExternalPaymentGateway
            externalPaymentGateway={gateway}
            position={'payment_method_below'}
            loadIframeImmediately={true}
            showTitle={false}
            key={''}
        />);

        expect(container.getElementsByClassName('payment').length).toBe(1);
        expect(container.getElementsByClassName('hidden').length).toBe(0);
    });

    describe('waiting while the shipping line is put on the order', () => {
        const gateway = {
            'is_test': true,
            'iframe_url': 'testURL',
            'base_url': 'testURL',
            'public_id': 'publicID',
            'location': 'payment_method_below',
            'currency': 'USD'
        };

        function renderGateway() {
            useGetExternalPaymentGatewaySectionMock.mockReturnValue({
                loading: false,
                isValidAddress: true,
                isValidShippingLine: true,
                notValidText: '',
                fieldSectionText: '',
                onLoad: () => 1,
                isValidExternalLoad: true,
            });
            return render(<ExternalPaymentGateway externalPaymentGateway={gateway} position={'payment_method_below'}
                loadIframeImmediately={false} showTitle={false} key={''}/>);
        }

        test.each(['shippingLines', 'shippingPageButton'])('is waiting, busy and inert while %s is loading, and keeps the iframe', (key) => {
            setLoading({[key]: true});
            const {getByTestId} = renderGateway();
            const block = getByTestId('external-payment-gateway-block');
            expect(block.classList.contains('payment__block--waiting')).toBe(true);
            expect(block.getAttribute('aria-busy')).toBe('true');
            expect(block.hasAttribute('inert')).toBe(true);
            expect(getByTestId('iframe')).toBeTruthy();
        });

        test('is not waiting when nothing about shipping is loading', () => {
            const {getByTestId} = renderGateway();
            const block = getByTestId('external-payment-gateway-block');
            expect(block.classList.contains('payment__block--waiting')).toBe(false);
            expect(block.hasAttribute('inert')).toBe(false);
        });

        test('is left alone once a payment is being taken', () => {
            setLoading({shippingPageButton: true, paymentButton: true});
            const {getByTestId} = renderGateway();
            const block = getByTestId('external-payment-gateway-block');
            expect(block.classList.contains('payment__block--waiting')).toBe(false);
            expect(block.hasAttribute('inert')).toBe(false);
        });
    });
});
