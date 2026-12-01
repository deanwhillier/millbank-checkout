import {renderHook, act} from '@testing-library/react-hooks';
import {useDispatchAutocompleteShippingData} from 'src/hooks';
import {IAutocompleteData} from 'src/types';
import {validateAddressOnTrigger} from 'src/library';
import {Constants} from 'src/constants';

jest.mock('src/library/validateAddressOnTrigger');

const mockDispatch = jest.fn();
jest.mock('react-redux', () => ({
    useDispatch: () => mockDispatch
}));

describe('Testing hook useDispatchAutocompleteShippingData', () => {
    beforeEach(() => {
        jest.resetAllMocks();
    });

    const autocompleteDataSet = [
        {numCalls: 8, autocompleteData: {address1: 'test'} as IAutocompleteData},
        {numCalls: 9, autocompleteData: {address1: 'test', address2: 'test2'} as IAutocompleteData},
        {numCalls: 9, autocompleteData: {address1: 'test', company: 'test2'} as IAutocompleteData},
        {numCalls: 10, autocompleteData: {address1: 'test', address2: 'test2', company: 'test3'} as IAutocompleteData},
    ];

    test.each(autocompleteDataSet)(
        'rendering the hook properly ($numCalls, $autocompleteData)',
        ({numCalls, autocompleteData}) => {
            const {result} = renderHook(() => useDispatchAutocompleteShippingData());

            act(() => {
                result.current(autocompleteData);
            });

            expect(mockDispatch).toBeCalledTimes(numCalls);
        });

    test('validates the address once after the fields are filled', () => {
        const {result} = renderHook(() => useDispatchAutocompleteShippingData());

        act(() => {
            result.current({address1: 'test'} as IAutocompleteData);
        });

        expect(validateAddressOnTrigger).toHaveBeenCalledTimes(1);
        expect(validateAddressOnTrigger).toHaveBeenCalledWith(Constants.SHIPPING);
    });

});
