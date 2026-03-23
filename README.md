## EAS build & OTA update cheatsheet



### Branch / channel mapping



- **`dev` profile** → `development` update channel (internal / dev installs)

- **`production` profile** → `production` update channel (live users)



### Common commands



- **Dev / internal build (Play internal or direct install)**  

  ```bash

  eas build --platform android --profile dev --auto-submit

  ```  

  Omit `--auto-submit` if you only want the artifact, not Play upload.



- **Production build (store release)**  

  ```bash

  eas build --platform android --profile production --auto-submit

  ```



- **Push JS-only OTA to internal / dev installs**  

  ```bash

  eas update --branch development --message "Bugfixes"

  ```



- **Push JS-only OTA to production users**  

  ```bash

  eas update --branch production --message "Bugfixes"

  ```



