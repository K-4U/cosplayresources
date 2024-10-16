import type {DefaultSession} from "next-auth";

declare module 'next-auth' {

    export interface Session extends DefaultSession {
        groups?: string[]
    }
}

// declare module 'next-auth/jwt' {
//     export interface JWT {
//         groups: string[]
//     }
// }