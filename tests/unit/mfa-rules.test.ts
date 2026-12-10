import {describe, expect, it} from 'vitest';
import {isStaffGroup, mayHoldStaffRole, mfaFactsOf, staffGroupsToRevoke} from '#modules/users/auth/mfa';

const withPassword = [{Name: 'custom:passwordSetAt', Value: '2026-12-01T00:00:00Z'}];

describe('mfaFactsOf', () => {
    it('reads the password signal and TOTP from the Cognito user', () => {
        expect(mfaFactsOf({UserAttributes: withPassword, UserMFASettingList: ['SOFTWARE_TOKEN_MFA']}))
            .toEqual({hasPassword: true, totpEnabled: true});
    });
    it('treats a missing or empty passwordSetAt as no password', () => {
        expect(mfaFactsOf({}).hasPassword).toBe(false);
        expect(mfaFactsOf({UserAttributes: [{Name: 'custom:passwordSetAt', Value: ''}]}).hasPassword).toBe(false);
    });
    it('does not count a factor the app does not offer as TOTP', () => {
        expect(mfaFactsOf({UserMFASettingList: ['SMS_MFA']}).totpEnabled).toBe(false);
    });
});

describe('mayHoldStaffRole', () => {
    it('allows a password account only with TOTP', () => {
        expect(mayHoldStaffRole({hasPassword: true, totpEnabled: false})).toBe(false);
        expect(mayHoldStaffRole({hasPassword: true, totpEnabled: true})).toBe(true);
    });
    it('allows an account without a password (provider-only login)', () => {
        expect(mayHoldStaffRole({hasPassword: false, totpEnabled: false})).toBe(true);
    });
});

describe('staffGroupsToRevoke', () => {
    it('revokes every staff group of an ineligible user, and nothing else', () => {
        expect(staffGroupsToRevoke({hasPassword: true, totpEnabled: false}, ['User', 'Moderator', 'Cosplayer'])).toEqual(['Moderator']);
        expect(staffGroupsToRevoke({hasPassword: true, totpEnabled: false}, ['Admin', 'Moderator'])).toEqual(['Admin', 'Moderator']);
    });
    it('revokes nothing for an eligible user', () => {
        expect(staffGroupsToRevoke({hasPassword: true, totpEnabled: true}, ['Admin'])).toEqual([]);
    });
});

describe('isStaffGroup', () => {
    it('knows the staff groups', () => {
        expect(isStaffGroup('Admin')).toBe(true);
        expect(isStaffGroup('Moderator')).toBe(true);
        expect(isStaffGroup('Cosplayer')).toBe(false);
    });
});
