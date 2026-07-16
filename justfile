# List all available recipes
default:
    @just --list

# Deploy the AWS Amplify Gen 2 sandbox backend (accepts additional ampx sandbox arguments)
sandbox *args="":
    npx ampx sandbox {{ args }}

# Destroy the AWS Amplify Gen 2 sandbox backend (accepts additional arguments, e.g., -y/--yes)
destroy-sandbox *args="":
    npx ampx sandbox delete {{ args }}

# Start the Vue 3 frontend application locally (accepts additional vite/npm run dev arguments)
frontend *args="":
    npm run dev -- {{ args }}

alias dev := frontend
alias deploy := sandbox
alias destroy := destroy-sandbox
