<script setup lang="ts">

import {useKeycloak} from "@josempgon/vue-keycloak";

const auth = useKeycloak();

console.dir(auth.username.value);
</script>

<template>
  <div>
    Hello {{ auth.username }}
  </div>
</template>

<style scoped>

</style>