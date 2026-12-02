#!/bin/sh
# Rewrite (not append) so repeated restarts of the same container don't
# accumulate duplicated variables in /etc/environment (read by cron jobs).
printenv | grep -v "no_proxy" > /etc/environment

chown clitools:clitools /rss

# Keep log files from growing forever inside the container layer.
# Any log above 20 MB keeps only its last 5000 lines on (re)start.
for LOG in /home/clitools/*.log; do
    [ -f "$LOG" ] || continue
    if [ "$(wc -c < "$LOG")" -gt 20971520 ]; then
        tail -n 5000 "$LOG" > "$LOG.tmp" && cat "$LOG.tmp" > "$LOG" && rm -f "$LOG.tmp"
    fi
done

# The ETL writes its results into a Docker named volume, which mounts owned by
# root by default — make it writable by the clitools user the cron jobs run as.
# Guarded so it's a no-op on deployments without the ETL (e.g. externo).
ETL_DIR=/home/clitools/jurisprudencia-privada-etl
if [ -d "$ETL_DIR" ]; then
    mkdir -p "$ETL_DIR/results"
    chown -R clitools:clitools "$ETL_DIR/results"
    if [ -f "/home/clitools/trigger-server.mjs" ]; then
        # Supervise the trigger-server: if the Node process dies, relaunch it
        # instead of leaving port 4000 dead while the container still looks "Up".
        (
            while true; do
                su -s /bin/sh clitools -c "/usr/local/bin/node /home/clitools/trigger-server.mjs" >> /home/clitools/trigger-server.log 2>&1
                RC=$?
                echo "[entrypoint] $(date -Iseconds) trigger-server terminou (codigo $RC); a relancar em 5s" >> /home/clitools/trigger-server.log
                sleep 5
            done
        ) &
    fi
fi

# exec so cron becomes PID 1 and receives SIGTERM directly on docker stop/restart
exec cron -f -L 15
