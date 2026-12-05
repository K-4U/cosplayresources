import {normalisePostcode} from './postcode'

/** What a person typed for a branch address, as the three text fields hold it (the number is text until it is checked). */
export interface AddressDraft {
    postcode: string
    houseNumber: string
    addition: string
}

export const emptyAddressDraft = (): AddressDraft => ({postcode: '', houseNumber: '', addition: ''})

/** The house number as a number, or undefined when it is not a usable one (1..99999). */
export function houseNumberOf(draft: AddressDraft): number | undefined {
    const value = Number(draft.houseNumber)
    return draft.houseNumber.trim() !== '' && Number.isInteger(value) && value >= 1 && value <= 99999 ? value : undefined
}

/** A postcode and a house number the server can look up. */
export const isCompleteAddress = (draft: AddressDraft): boolean => !!normalisePostcode(draft.postcode) && houseNumberOf(draft) !== undefined
