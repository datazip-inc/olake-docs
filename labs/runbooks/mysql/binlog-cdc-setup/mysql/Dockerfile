# The official MySQL images ship no mysqlbinlog. This image is the lab's MySQL image plus the
# mysqlbinlog binary from the client package of the same version, checked against the MySQL
# signing key that the official image already carries. The server binary is not changed.
ARG MYSQL_IMAGE=mysql:8.4.13
FROM ${MYSQL_IMAGE}
ARG CLIENT_RPM_URL
RUN set -eux; \
    cd /tmp; \
    curl -fsSL -o client.rpm "$CLIENT_RPM_URL"; \
    rpm --import /etc/pki/rpm-gpg/RPM-GPG-KEY-mysql; \
    rpm -K client.rpm; \
    if command -v rpm2archive > /dev/null; then \
      rpm2archive client.rpm && tar -xzf client.rpm.tgz ./usr/bin/mysqlbinlog; \
    else \
      rpm2cpio client.rpm | cpio -idm ./usr/bin/mysqlbinlog; \
    fi; \
    install -m 0755 usr/bin/mysqlbinlog /usr/bin/mysqlbinlog; \
    rm -rf /tmp/client.rpm /tmp/client.rpm.tgz /tmp/usr; \
    mysqlbinlog --version
