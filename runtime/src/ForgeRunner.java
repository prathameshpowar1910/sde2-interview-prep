package forge;
import javax.tools.JavaCompiler;
import javax.tools.ToolProvider;
import java.io.*;
import java.net.URL;
import java.net.URLClassLoader;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;

public final class ForgeRunner {
    private static final Path WORK = Path.of("/files/forge-work");
    private static void write(String name, String value) throws IOException {
        Files.writeString(Path.of("/files/" + name), value, StandardCharsets.UTF_8);
    }
    public static void main(String[] args) {
        PrintStream originalOut = System.out;
        PrintStream originalErr = System.err;
        InputStream originalIn = System.in;
        ClassLoader originalContextLoader = Thread.currentThread().getContextClassLoader();
        try {
            int count = Integer.parseInt(args[0]);
            if (count < 1 || count > 10) throw new IllegalArgumentException("Invalid test count");
            Path classes = WORK.resolve("classes");
            if (Files.exists(classes)) {
                try (var paths = Files.walk(classes)) {
                    paths.sorted(java.util.Comparator.reverseOrder()).forEach(path -> {
                        try { Files.deleteIfExists(path); } catch (IOException ignored) {}
                    });
                }
            }
            Files.createDirectories(classes);
            Path source = WORK.resolve("Main.java");
            Files.copy(Path.of("/str/source.java"), source, StandardCopyOption.REPLACE_EXISTING);
            JavaCompiler compiler = ToolProvider.getSystemJavaCompiler();
            if (compiler == null) throw new IllegalStateException("The Java compiler is not available in this browser runtime.");
            ByteArrayOutputStream compileOut = new ByteArrayOutputStream();
            ByteArrayOutputStream compileErr = new ByteArrayOutputStream();
            int compileStatus = compiler.run(null, compileOut, compileErr, "-proc:none", "--release", "17",
                    "-d", classes.toString(), source.toString());
            String diagnostics = compileOut.toString(StandardCharsets.UTF_8) + compileErr.toString(StandardCharsets.UTF_8);
            write("forge-compile.txt", diagnostics);
            if (compileStatus != 0) {
                for (int i = 0; i < count; i++) write("forge-status-" + i + ".txt", "COMPILE_ERROR");
                return;
            }
            for (int i = 0; i < count; i++) {
                ByteArrayOutputStream stdout = new ByteArrayOutputStream();
                ByteArrayOutputStream stderr = new ByteArrayOutputStream();
                String stdin = Files.readString(Path.of("/str/test-" + i + ".txt"), StandardCharsets.UTF_8);
                String status = "OK";
                try (URLClassLoader loader = new URLClassLoader(new URL[]{classes.toUri().toURL()}, ClassLoader.getPlatformClassLoader());
                     PrintStream out = new PrintStream(stdout, true, StandardCharsets.UTF_8);
                     PrintStream err = new PrintStream(stderr, true, StandardCharsets.UTF_8)) {
                    System.setIn(new ByteArrayInputStream(stdin.getBytes(StandardCharsets.UTF_8)));
                    System.setOut(out);
                    System.setErr(err);
                    Thread.currentThread().setContextClassLoader(loader);
                    Class<?> main = Class.forName("Main", true, loader);
                    main.getMethod("main", String[].class).invoke(null, (Object) new String[0]);
                } catch (java.lang.reflect.InvocationTargetException e) {
                    Throwable cause = e.getCause() == null ? e : e.getCause();
                    status = "RUNTIME_ERROR";
                    stderr.write((cause.getClass().getName() + ": " + String.valueOf(cause.getMessage())).getBytes(StandardCharsets.UTF_8));
                } catch (Throwable e) {
                    status = "RUNTIME_ERROR";
                    stderr.write((e.getClass().getName() + ": " + String.valueOf(e.getMessage())).getBytes(StandardCharsets.UTF_8));
                } finally {
                    System.setIn(originalIn);
                    System.setOut(originalOut);
                    System.setErr(originalErr);
                    Thread.currentThread().setContextClassLoader(originalContextLoader);
                }
                write("forge-status-" + i + ".txt", status);
                write("forge-stdout-" + i + ".txt", stdout.toString(StandardCharsets.UTF_8));
                write("forge-stderr-" + i + ".txt", stderr.toString(StandardCharsets.UTF_8));
            }
        } catch (Throwable e) {
            try { write("forge-runner-error.txt", e.getClass().getName() + ": " + String.valueOf(e.getMessage())); }
            catch (IOException ignored) {}
        } finally {
            System.setIn(originalIn);
            System.setOut(originalOut);
            System.setErr(originalErr);
            Thread.currentThread().setContextClassLoader(originalContextLoader);
        }
    }
}
