<script setup lang="ts">

const {
  status,
  data,
  lastRefreshedAt,
  getCsrfToken,
  getProviders,
  getSession,
  signIn,
  signOut
} = useAuth()

const session = ref()

getSession().then((session) => {
  // console.log("session got");
  session.value = session
})

</script>

<template>
  <div>
    <button @click="() => signIn('keycloak')">Sign In</button>
    <button @click="signOut">Sign Out</button>
    <pre>{{ data }}</pre>
    <pre>{{ session }}</pre>
  </div>
</template>

<style scoped>

</style>